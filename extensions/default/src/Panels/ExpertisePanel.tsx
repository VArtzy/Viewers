import React, { useEffect, useState, useCallback } from 'react';
import { DicomMetadataStore } from '@ohif/core';
import { ScrollArea } from '@ohif/ui-next';

/**
 * ExpertisePanel fetches and displays expertise (radiology report) data
 * from the configured expertise API endpoint for the currently loaded study.
 *
 * The panel uses the study's AccessionNumber to query the expertise API.
 * Configuration is provided via window.config.expertise_host.
 *
 * The expertise_host endpoint should accept GET requests with the
 * AccessionNumber as a URL parameter, e.g.:
 *   POST /api/expertise with body { AccessionNumber: "..." }
 * or:
 *   GET /api/expertise/{AccessionNumber}
 *
 * Expected API response format:
 * {
 *   "status_code": 200,
 *   "data": {
 *     "ekspertiseResult": "<HTML string of expertise result>",
 *     "orderingPhysician": "Dr. X",
 *     "radiologist": "Dr. Y",
 *     "expertiseDttm": "2024-01-01 10:00:00"
 *   }
 * }
 *
 * Or error format:
 * {
 *   "error": true,
 *   "message": "Error description"
 * }
 */
function ExpertisePanel() {
  const [expertiseData, setExpertiseData] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [expertiseError, setExpertiseError] = useState(null);
  const [accessionNumber, setAccessionNumber] = useState(null);

  /**
   * Get the AccessionNumber from the currently loaded study.
   */
  const fetchAccessionNumber = useCallback(() => {
    try {
      const studyInstanceUIDs = DicomMetadataStore.getStudyInstanceUIDs();
      if (!studyInstanceUIDs || studyInstanceUIDs.length === 0) {
        return null;
      }

      // Use the first (primary) study
      const study = DicomMetadataStore.getStudy(studyInstanceUIDs[0]);
      if (!study) {
        return null;
      }

      return study.AccessionNumber || null;
    } catch (err) {
      console.warn('ExpertisePanel: Could not fetch AccessionNumber', err);
      return null;
    }
  }, []);

  /**
   * Fetch expertise data from the configured API endpoint.
   */
  const fetchExpertiseData = useCallback(async accNumber => {
    if (!accNumber) {
      return;
    }

    // Check if window.config.expertise_host exists
    if (
      !window.config?.expertise_host ||
      typeof window.config.expertise_host !== 'string' ||
      window.config.expertise_host.length === 0
    ) {
      setExpertiseError('Expertise host is not configured');
      return;
    }

    setIsLoading(true);
    setExpertiseError(null);

    try {
      const expertiseHost = window.config.expertise_host;

      // Build URL - support both path-style and query-style APIs
      let url;
      if (expertiseHost.includes('{AccessionNumber}')) {
        url = expertiseHost.replace('{AccessionNumber}', encodeURIComponent(accNumber));
      } else if (expertiseHost.includes('{accessionNumber}')) {
        url = expertiseHost.replace('{accessionNumber}', encodeURIComponent(accNumber));
      } else {
        // Default: POST with JSON body containing AccessionNumber
        url = expertiseHost;
      }

      // Determine if POST with body or GET
      let response;
      if (url === expertiseHost && !expertiseHost.includes('{')) {
        // POST with JSON body
        response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ AccessionNumber: accNumber }),
        });
      } else {
        // GET to constructed URL
        response = await fetch(url);
      }

      const resp = await response.json();
      console.log('Expertise Response:', resp);

      if (resp?.error) {
        setExpertiseError(resp.message || resp.error);
        return;
      }

      if (resp?.status_code === 200 && resp?.data) {
        const expertiseItem = { ...resp.data };

        // UTF-8 safe base64 decoding (in case data is base64 encoded)
        const decodeBase64 = str => {
          try {
            const binary = atob(str);
            const bytes = new Uint8Array(binary.length);
            for (let i = 0; i < binary.length; i++) {
              bytes[i] = binary.charCodeAt(i);
            }
            return new TextDecoder('utf-8').decode(bytes);
          } catch (e) {
            console.error('Error decoding base64 string:', e);
            return str;
          }
        };

        // Decode known base64 fields
        if (expertiseItem.ekspertiseResult) {
          expertiseItem.ekspertiseResult = decodeBase64(expertiseItem.ekspertiseResult);
        }

        setExpertiseData(expertiseItem);
      } else if (resp?.data) {
        // Alternative response format (no status_code wrapper)
        setExpertiseData(resp.data);
      } else if (resp?.status === 'OK' && resp?.PatientMetadata?.Expertise?.length > 0) {
        // cloud-radione /api/send response format
        const exp = resp.PatientMetadata.Expertise[0];
        setExpertiseData({
          ekspertiseResult: exp.Result,
          orderingPhysician: resp.PatientMetadata.ReferringDoctorName,
          radiologist: exp.Doctor || resp.PatientMetadata.ReadingDoctorName,
          expertiseDttm: exp.CreatedAt,
        });
      } else {
        setExpertiseError('No expertise data found for this study');
      }
    } catch (err) {
      console.error('ExpertisePanel: Fetch error', err);
      setExpertiseError(`Failed to load expertise data: ${err.message}`);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Watch for study changes and fetch accession number + expertise
  useEffect(() => {
    const { unsubscribe } = DicomMetadataStore.subscribe(
      DicomMetadataStore.EVENTS.STUDY_ADDED,
      () => {
        const accNumber = fetchAccessionNumber();
        if (accNumber && accNumber !== accessionNumber) {
          setAccessionNumber(accNumber);
          fetchExpertiseData(accNumber);
        }
      }
    );

    // Initial fetch (with a small delay to ensure study is loaded)
    const timer = setTimeout(() => {
      const initialAccNumber = fetchAccessionNumber();
      if (initialAccNumber) {
        setAccessionNumber(initialAccNumber);
        fetchExpertiseData(initialAccNumber);
      }
    }, 500);

    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [fetchAccessionNumber, fetchExpertiseData, accessionNumber]);

  // Render loading state
  if (isLoading) {
    return (
      <ScrollArea className="border-input bg-background h-full w-full rounded-md border py-2 px-3 text-base text-white">
        <h3 className="mb-4 text-xl font-bold">Expertise</h3>
        <div className="flex items-center justify-center py-8">
          <div className="text-primary">Loading expertise data...</div>
        </div>
      </ScrollArea>
    );
  }

  // Render error state
  if (expertiseError) {
    return (
      <ScrollArea className="border-input bg-background h-full w-full rounded-md border py-2 px-3 text-base text-white">
        <h3 className="mb-4 text-xl font-bold">Expertise</h3>
        <p className="text-red-500">{expertiseError}</p>
      </ScrollArea>
    );
  }

  // Render empty state (no data yet)
  if (!expertiseData) {
    return (
      <ScrollArea className="border-input bg-background h-full w-full rounded-md border py-2 px-3 text-base text-white">
        <h3 className="mb-4 text-xl font-bold">Expertise</h3>
        <p className="text-gray-400">
          {accessionNumber
            ? 'No expertise data available for this study.'
            : 'Waiting for study to load...'}
        </p>
      </ScrollArea>
    );
  }

  // Build formatted data sections for display
  const formattedData = [
    { label: 'Dokter Pengirim', value: expertiseData.orderingPhysician || '' },
    { label: 'Dokter Radiologis', value: expertiseData.radiologist || '' },
    { label: 'Waktu Expertise', value: expertiseData.expertiseDttm || '' },
  ].filter(item => item.value);

  return (
    <ScrollArea className="border-input bg-background h-full w-full rounded-md border py-2 px-3 text-base text-white">
      <h3 className="mb-4 text-xl font-bold">Expertise</h3>

      {/* Meta Information */}
      {formattedData.map((section, index) => (
        <div
          key={index}
          className="mb-4"
        >
          <h5 className="text-lg font-bold">{section.label}:</h5>
          <p className="break-words">{section.value}</p>
        </div>
      ))}

      {/* Expertise Result (HTML) */}
      {expertiseData.ekspertiseResult && (
        <div className="mb-4">
          <h5 className="text-lg font-bold">Hasil Expertise:</h5>
          <div
            className="leading-6"
            dangerouslySetInnerHTML={{ __html: expertiseData.ekspertiseResult }}
          />
        </div>
      )}
    </ScrollArea>
  );
}

export default ExpertisePanel;

import React, { useEffect, useState, useCallback } from 'react';
import { useViewportGrid, ScrollArea } from '@ohif/ui-next';
import { useSystem } from '@ohif/core';

function ExpertisePanel() {
  const [expertiseData, setExpertiseData] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [expertiseError, setExpertiseError] = useState(null);
  const [studyUID, setStudyUID] = useState(null);

  const { servicesManager } = useSystem();
  const { displaySetService } = servicesManager.services;
  const [{ activeViewportId, viewports }] = useViewportGrid();

  useEffect(() => {
    if (!activeViewportId) return;
    const vp = viewports.get(activeViewportId);
    if (!vp?.displaySetInstanceUIDs?.length) return;

    const dsUID = vp.displaySetInstanceUIDs[0];
    try {
      const ds = displaySetService.getDisplaySetByUID(dsUID);
      if (ds?.StudyInstanceUID) {
        setStudyUID(ds.StudyInstanceUID);
      }
    } catch (e) {
      console.warn('[Expertise] Could not get display set:', e);
    }
  }, [activeViewportId, viewports, displaySetService]);

  const fetchExpertise = useCallback(async (uid) => {
    if (!uid) return;
    const host = window.config?.expertise_host;
    if (!host) {
      setExpertiseError('expertise_host not configured');
      return;
    }
    setIsLoading(true);
    setExpertiseError(null);
    setExpertiseData(null);

    try {
      const url = host.replace('{StudyUID}', encodeURIComponent(uid));
      const response = await fetch(url);
      const resp = await response.json();
      if (resp?.status_code === 200 && resp?.data) {
        setExpertiseData(resp.data);
      } else if (resp?.error) {
        setExpertiseError(resp.message || resp.error);
      } else {
        setExpertiseError('No expertise data found');
      }
    } catch (err) {
      setExpertiseError(`Fetch failed: ${err.message}`);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchExpertise(studyUID);
  }, [studyUID, fetchExpertise]);

  if (isLoading) {
    return (
      <ScrollArea className="border-input bg-background h-full w-full rounded-md border py-2 px-3 text-base text-white">
        <h3 className="mb-4 text-xl font-bold">Expertise</h3>
        <div className="text-primary">Loading...</div>
      </ScrollArea>
    );
  }

  if (expertiseError) {
    return (
      <ScrollArea className="border-input bg-background h-full w-full rounded-md border py-2 px-3 text-base text-white">
        <h3 className="mb-4 text-xl font-bold">Expertise</h3>
        <p className="text-red-500">{expertiseError}</p>
      </ScrollArea>
    );
  }

  if (!expertiseData) {
    return (
      <ScrollArea className="border-input bg-background h-full w-full rounded-md border py-2 px-3 text-base text-white">
        <h3 className="mb-4 text-xl font-bold">Expertise</h3>
        <p className="text-gray-400">Waiting for study to load...</p>
      </ScrollArea>
    );
  }

  return (
    <ScrollArea className="border-input bg-background h-full w-full rounded-md border py-2 px-3 text-base text-white">
      <h3 className="mb-4 text-xl font-bold">Expertise</h3>

      {expertiseData.orderingPhysician ? (
        <div className="mb-2"><span className="font-bold">Dokter Pengirim: </span>{expertiseData.orderingPhysician}</div>
      ) : null}
      {expertiseData.radiologist ? (
        <div className="mb-2"><span className="font-bold">Dokter Radiologis: </span>{expertiseData.radiologist}</div>
      ) : null}
      {expertiseData.expertiseDttm ? (
        <div className="mb-2"><span className="font-bold">Waktu: </span>{expertiseData.expertiseDttm}</div>
      ) : null}

      {expertiseData.ekspertiseResult ? (
        <div className="mt-3">
          <h5 className="font-bold mb-1">Hasil Expertise:</h5>
          <div className="text-sm leading-relaxed whitespace-pre-wrap"
            dangerouslySetInnerHTML={{ __html: expertiseData.ekspertiseResult }} />
        </div>
      ) : null}
    </ScrollArea>
  );
}

export default ExpertisePanel;

import { useCallback, useEffect, useState } from "react";
import { readDeviceRecord, writeDevice, writeDeviceJSON } from "@/lib/deviceStore";

/** path → signature of the file's diff when it was ticked. */
type ViewedMap = Record<string, string>;

/** Files ticked as viewed in a review, per device. */
export function useViewedFiles(key: string) {
  const [viewed, setViewed] = useState<ViewedMap>(() => readDeviceRecord<string>(key));

  useEffect(() => {
    setViewed(readDeviceRecord<string>(key));
  }, [key]);

  const setFileViewed = useCallback(
    (path: string, signature: string | null) => {
      setViewed((current) => {
        const next = { ...current };
        if (signature === null) delete next[path];
        else next[path] = signature;
        if (Object.keys(next).length === 0) writeDevice(key, null);
        else writeDeviceJSON(key, next);
        return next;
      });
    },
    [key]
  );

  return { viewed, setFileViewed };
}

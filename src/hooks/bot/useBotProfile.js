// Cấp hồ sơ trợ lý và Blob URL của VRM tùy chỉnh, tự thu hồi URL khi đổi model hoặc unmount.
import { useCallback, useEffect, useRef, useState } from 'react';
import { loadBotProfile, subscribeBotProfile } from '../../storage/botProfileStore';
import { normalizeAssistantName, normalizeWakePhrase } from '../../utils/vrmValidator';

const toProfile = (record, modelUrl) => {
  const assistantName = normalizeAssistantName(record?.assistantName);
  return {
    assistantName,
    wakePhrase: normalizeWakePhrase(record?.wakePhrase, assistantName),
    voiceURI: record?.voiceURI || '',
    enabled: record?.enabled !== false,
    modelUrl,
  };
};

export default function useBotProfile(userId) {
  const [profile, setProfile] = useState(() => toProfile(null, undefined));
  const urlRef = useRef(null);

  const apply = useCallback((record) => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = record?.avatarBlob ? URL.createObjectURL(record.avatarBlob) : null;
    setProfile(toProfile(record, urlRef.current ?? undefined));
  }, []);

  useEffect(() => {
    let active = true;
    const refresh = () => loadBotProfile(userId)
      .then((record) => { if (active) apply(record); })
      .catch(() => { if (active) apply(null); });
    refresh();
    const unsubscribe = subscribeBotProfile(userId, refresh);
    return () => {
      active = false;
      unsubscribe();
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    };
  }, [userId, apply]);

  return profile;
}

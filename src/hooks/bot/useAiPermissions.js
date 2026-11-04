// Tải danh mục và quyền trợ lý từ server, cache trong bộ nhớ, cập nhật khi thiết bị khác đổi quyền.
import { useCallback, useEffect, useState } from 'react';
import { getAiCapabilities, getAiPermissions, updateAiPermissions } from '../../api/ai.api';
import { useSocket } from '../useSocket';

const INITIAL = { catalog: [], permissions: {}, loading: true, error: '' };

export default function useAiPermissions() {
  const { on } = useSocket();
  const [state, setState] = useState(INITIAL);

  useEffect(() => {
    let active = true;
    Promise.all([getAiCapabilities(), getAiPermissions()])
      .then(([catalog, permissions]) => {
        if (active) setState({ catalog, permissions, loading: false, error: '' });
      })
      .catch(() => {
        if (active) setState({ ...INITIAL, loading: false, error: 'Không thể tải quyền của trợ lý' });
      });
    return () => { active = false; };
  }, []);

  useEffect(() => on('ai:permissions_changed', ({ permissions } = {}) => {
    if (permissions && typeof permissions === 'object') setState((current) => ({ ...current, permissions }));
  }), [on]);

  const update = useCallback(async (field, value, proof) => {
    const permissions = await updateAiPermissions({ [field]: value }, proof);
    setState((current) => ({ ...current, permissions }));
  }, []);

  return { ...state, update };
}

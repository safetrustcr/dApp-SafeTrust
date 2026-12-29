import { useEffect, useState } from 'react';
import { getActivity, listApprovals, getLimits } from '../../lib/api/agent';

export function useAgentActivity() {
  const [state, setState] = useState<{ loading: boolean; data?: unknown; error?: string }>({ loading: true });
  useEffect(() => {
    getActivity().then((data) => setState({ loading: false, data })).catch((error) => setState({ loading: false, error: String(error) }));
  }, []);
  return state;
}

export function useAgentApprovals() {
  const [state, setState] = useState<{ loading: boolean; data?: unknown; error?: string }>({ loading: true });
  useEffect(() => {
    listApprovals().then((data) => setState({ loading: false, data })).catch((error) => setState({ loading: false, error: String(error) }));
  }, []);
  return state;
}

export function useAgentLimits() {
  const [state, setState] = useState<{ loading: boolean; data?: unknown; error?: string }>({ loading: true });
  useEffect(() => {
    getLimits().then((data) => setState({ loading: false, data })).catch((error) => setState({ loading: false, error: String(error) }));
  }, []);
  return state;
}

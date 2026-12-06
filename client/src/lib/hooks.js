import { useCallback, useEffect, useState } from 'react'
import { api, errMsg } from './api'

// small data-loading hook: const { data, loading, error, reload } = useApi('/classes')
export function useApi(path, { skip = false } = {}) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(!skip)
  const [error, setError] = useState(null)
  const reload = useCallback(async () => {
    if (!path) return
    setLoading(true)
    try {
      const r = await api.get(path)
      setData(r.data)
      setError(null)
    } catch (e) {
      setError(errMsg(e))
    } finally {
      setLoading(false)
    }
  }, [path])
  useEffect(() => { if (!skip) reload() }, [reload, skip])
  return { data, setData, loading, error, reload }
}

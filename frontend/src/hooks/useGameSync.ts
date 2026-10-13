import { useState, useEffect, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { ApiError, apiGet, apiPost, getAuthToken } from '../lib/api'

type ProgressResponse = {
  totalTaps: number
  money: number
  drops: number[][]
}

const SYNC_INTERVAL_MS = 2000

export function useGameSync() {
  const [totalMoney, setTotalMoney] = useState(0)
  const [totalTaps, setTotalTaps] = useState(0)

  const navigate = useNavigate()
  const loadedRef = useRef(false)
  const rollsRef = useRef(0)
  const unsavedMoneyRef = useRef(0)
  const dropQueueRef = useRef<{ start: number; outcomes: number[][] }>({ start: 0, outcomes: [] })
  const syncChainRef = useRef<Promise<boolean>>(Promise.resolve(true))

  const applyProgress = useCallback((data: ProgressResponse) => {
    dropQueueRef.current = { start: data.totalTaps, outcomes: data.drops }
    rollsRef.current = Math.max(rollsRef.current, data.totalTaps)
    setTotalTaps(rollsRef.current)
    setTotalMoney(data.money + unsavedMoneyRef.current)
  }, [])

  const handleError = useCallback((error: unknown, action: string) => {
    if (error instanceof ApiError && error.status === 401) {
      localStorage.removeItem('token')
      navigate('/')
    } else {
      console.error(`Failed to ${action}`)
    }
  }, [navigate])

  const pushProgress = useCallback(async (): Promise<boolean> => {
    if (!loadedRef.current) return false

    const moneyToSend = unsavedMoneyRef.current
    unsavedMoneyRef.current = 0

    try {
      const data = await apiPost<ProgressResponse>('/user/sync', { rolls: rollsRef.current, money: moneyToSend })
      applyProgress(data)
      return true
    } catch (error) {
      unsavedMoneyRef.current += moneyToSend
      handleError(error, 'sync progress to backend')
      return false
    }
  }, [applyProgress, handleError])

  const syncProgress = useCallback((): Promise<boolean> => {
    syncChainRef.current = syncChainRef.current.then(pushProgress, pushProgress)
    return syncChainRef.current
  }, [pushProgress])

  useEffect(() => {
    if (!getAuthToken()) {
      navigate('/')
      return
    }

    apiGet<ProgressResponse>('/user/stats')
      .then(data => {
        applyProgress(data)
        loadedRef.current = true
      })
      .catch(error => handleError(error, 'load progress from backend'))

    const interval = setInterval(() => void syncProgress(), SYNC_INTERVAL_MS)

    const flush = () => {
      if (!loadedRef.current) return
      const moneyToSend = unsavedMoneyRef.current
      unsavedMoneyRef.current = 0
      void apiPost('/user/sync', { rolls: rollsRef.current, money: moneyToSend }, { keepalive: true })
        .catch(() => { unsavedMoneyRef.current += moneyToSend })
    }
    window.addEventListener('pagehide', flush)

    return () => {
      clearInterval(interval)
      window.removeEventListener('pagehide', flush)
      void syncProgress()
    }
  }, [navigate, applyProgress, handleError, syncProgress])

  const nextRoll = useCallback((): number[] | null => {
    const { start, outcomes } = dropQueueRef.current
    const outcome = outcomes[rollsRef.current - start]
    if (!outcome) return null

    rollsRef.current += 1
    setTotalTaps(rollsRef.current)
    return outcome
  }, [])

  const addMoney = useCallback((amount: number) => {
    setTotalMoney(prev => prev + amount)
    unsavedMoneyRef.current += amount
  }, [])

  return { totalMoney, setTotalMoney, totalTaps, addMoney, nextRoll, syncProgress }
}

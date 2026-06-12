/**
 * useWebSocket.js
 * ───────────────
 * Singleton WebSocket connection to the backend at ws://localhost:8000/ws.
 *
 * Returns { on } where:
 *   on(eventName, callback) — subscribe to a typed backend event.
 *     Returns an unsubscribe function so it works directly as a useEffect
 *     cleanup return:
 *       useEffect(() => on('search_progress', handler), [on, handler])
 *
 * Backend messages arrive as JSON: { event: string, data: any }
 * The socket auto-reconnects with exponential back-off when disconnected.
 */

import { useEffect, useRef, useCallback } from 'react'

const WS_URL = 'ws://localhost:8000/ws'

// ── Singleton socket state (shared across all hook consumers) ────────────────

let socket = null
let reconnectTimer = null
let reconnectDelay = 1000 // ms, doubles on each failure up to 30s

/** Map<eventName, Set<callback>> */
const listeners = new Map()

function emit(event, data) {
  const cbs = listeners.get(event)
  if (cbs) cbs.forEach(cb => cb(data))
}

function connect() {
  if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
    return
  }

  try {
    socket = new WebSocket(WS_URL)
  } catch (e) {
    // Backend not running — retry after delay
    reconnectTimer = setTimeout(() => {
      reconnectDelay = Math.min(reconnectDelay * 2, 30_000)
      connect()
    }, reconnectDelay)
    return
  }

  socket.onopen = () => {
    reconnectDelay = 1000 // reset back-off
    // Keep-alive ping every 25 s
    socket._pingInterval = setInterval(() => {
      if (socket && socket.readyState === WebSocket.OPEN) {
        socket.send('ping')
      }
    }, 25_000)
  }

  socket.onmessage = (e) => {
    if (e.data === 'pong') return
    try {
      const { event, data } = JSON.parse(e.data)
      emit(event, data)
    } catch {
      // ignore malformed frames
    }
  }

  socket.onclose = () => {
    if (socket) clearInterval(socket._pingInterval)
    // Reconnect with back-off (cap at 30 s)
    reconnectTimer = setTimeout(() => {
      reconnectDelay = Math.min(reconnectDelay * 2, 30_000)
      connect()
    }, reconnectDelay)
  }

  socket.onerror = () => {
    socket.close()
  }
}

// Start connection eagerly so progress events are never missed
if (typeof window !== 'undefined') {
  connect()
}

// ── Hook ─────────────────────────────────────────────────────────────────────

export function useWebSocket() {
  // Keep a ref to all subscriptions added by this hook instance so we can
  // clean them all up when the component unmounts.
  const subsRef = useRef([])

  useEffect(() => {
    // Ensure the singleton is connected
    connect()

    return () => {
      // Remove every subscription this instance registered
      subsRef.current.forEach(({ event, cb }) => {
        const cbs = listeners.get(event)
        if (cbs) {
          cbs.delete(cb)
          if (cbs.size === 0) listeners.delete(event)
        }
      })
      subsRef.current = []
    }
  }, [])

  /**
   * Subscribe to a backend event.
   * @param {string} event   - e.g. 'search_progress', 'search_complete'
   * @param {Function} cb    - called with the event's data payload
   * @returns {Function}     - unsubscribe function (use as useEffect cleanup)
   */
  const on = useCallback((event, cb) => {
    if (!listeners.has(event)) listeners.set(event, new Set())
    listeners.get(event).add(cb)
    subsRef.current.push({ event, cb })

    // Return unsubscribe so callers can use: useEffect(() => on(...), [])
    return () => {
      const cbs = listeners.get(event)
      if (cbs) {
        cbs.delete(cb)
        if (cbs.size === 0) listeners.delete(event)
      }
      subsRef.current = subsRef.current.filter(s => s.cb !== cb)
    }
  }, [])

  return { on }
}

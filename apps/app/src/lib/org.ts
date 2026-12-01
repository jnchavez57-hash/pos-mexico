import { useSyncExternalStore } from 'react'

const KEY = 'pos.orgId'
const listeners = new Set<() => void>()

function read(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

let current = read()

/** Negocio activo en este dispositivo. Se recuerda entre visitas si el navegador lo permite. */
export function setSelectedOrg(id: string | null): void {
  current = id
  try {
    if (id) localStorage.setItem(KEY, id)
    else localStorage.removeItem(KEY)
  } catch {
    // Sin almacenamiento local solo se pierde la preferencia al recargar.
  }
  for (const listener of listeners) listener()
}

export function useSelectedOrg(): string | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    () => current,
  )
}

declare global {
  interface Window {
    __LOOKI_CONFIG__?: {
      googleMapsApiKey?: string
      googleMapId?: string
    }
  }
}

const runtimeConfig = typeof window === 'undefined' ? undefined : window.__LOOKI_CONFIG__

export const googleMapsApiKey = (
  runtimeConfig?.googleMapsApiKey || import.meta.env.VITE_GOOGLE_MAPS_API_KEY || ''
).trim()

export const googleMapId = (
  runtimeConfig?.googleMapId || import.meta.env.VITE_GOOGLE_MAP_ID || ''
).trim()

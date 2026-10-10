import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'co.gov.secretariasalud.actas',
  appName: 'Secretaria Salud Actas',
  webDir: 'dist',
  android: { path: 'movil/android' },
  ios: { path: 'movil/ios' },
}

export default config

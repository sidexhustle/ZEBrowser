import type { Services } from './contracts'
import { createMockServices } from './mock-services'

/**
 * The single place where platform services are chosen. The Electron build will replace
 * the mocks with implementations backed by the main process.
 */
export const services: Services = createMockServices()

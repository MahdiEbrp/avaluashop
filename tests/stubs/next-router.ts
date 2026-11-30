import { vi } from 'vitest'

import { routerMock } from '../unit/support/navigation'

const useRouter = vi.fn(() => routerMock)

const nextRouter = { useRouter }

export default nextRouter
export { useRouter }

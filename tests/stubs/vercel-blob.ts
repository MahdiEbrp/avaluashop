import { vi } from 'vitest'

/**
 * `@vercel/blob/client` signs tokens with the store's secret and, on the
 * callback leg, verifies a signature. Neither is reproducible in a unit test,
 * so this double records the options the route hands over and lets a test
 * decide whether the SDK accepts or refuses.
 */
export const handleUploadMock = vi.fn()

export const handleUpload = (options: unknown) => handleUploadMock(options)

/**
 * The browser-side `upload`. The panel calls it with the key it built and the
 * file; the double resolves with whatever the test put in `uploadResult`.
 */
export const uploadMock = vi.fn()

export const upload = (...args: unknown[]) => uploadMock(...args)

export const resetBlobStub = () => {
   handleUploadMock.mockReset()
   uploadMock.mockReset()
   handleUploadMock.mockResolvedValue({ type: 'blob.generate-client-token', clientToken: 'tok' })
   uploadMock.mockResolvedValue({
      url: 'https://store1.public.blob.vercel-storage.com/avalunashop/abc12345.png',
      pathname: 'avalunashop/abc12345.png',
   })
}

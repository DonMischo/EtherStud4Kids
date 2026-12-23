/** Bytes → base64. In pieces, because spreading a large document (e.g. one with
 *  a pasted image) into a single call exceeds the maximum number of arguments. */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

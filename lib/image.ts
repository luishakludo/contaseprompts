export function shrinkImage(dataUrl: string, size = 160, quality = 0.8): Promise<string> {
  return new Promise((resolve) => {
    const image = new Image()
    image.crossOrigin = "anonymous"
    image.onload = () => {
      const canvas = document.createElement("canvas")
      canvas.width = size
      canvas.height = size
      const context = canvas.getContext("2d")
      if (!context) return resolve(dataUrl)
      const side = Math.min(image.width, image.height)
      context.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, size, size)
      resolve(canvas.toDataURL("image/jpeg", quality))
    }
    image.onerror = () => resolve(dataUrl)
    image.src = dataUrl
  })
}

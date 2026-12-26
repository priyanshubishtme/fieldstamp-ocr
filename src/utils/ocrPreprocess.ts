export function preprocess(source: Uint8ClampedArray, width: number, height: number) {
  const scale = width < 900 ? 2 : 1
  const gray = new Uint8ClampedArray(width * height)
  let min = 255, max = 0, sum = 0
  for (let i = 0; i < gray.length; i++) {
    const j = i * 4
    const value = Math.round(source[j] * 0.299 + source[j + 1] * 0.587 + source[j + 2] * 0.114)
    gray[i] = value
    min = Math.min(min, value)
    max = Math.max(max, value)
    sum += value
  }
  const range = max - min
  const inverted = sum / gray.length < 96 && range > 40
  const data = new Uint8ClampedArray(gray.length * scale * scale * 4)
  for (let y = 0; y < height * scale; y++) {
    for (let x = 0; x < width * scale; x++) {
      const v = gray[Math.floor(y / scale) * width + Math.floor(x / scale)]
      const contrast = range ? (v - min) * 255 / range : v
      const index = (y * width * scale + x) * 4
      data.fill(inverted ? 255 - contrast : contrast, index, index + 3)
      data[index + 3] = 255
    }
  }
  return { data, width: width * scale, height: height * scale, scale, inverted }
}

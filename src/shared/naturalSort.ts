// Lọc + sắp xếp tên tệp ảnh trong thư mục (thuần, dùng ở main).

export const IMAGE_EXTENSIONS: readonly string[] = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp']

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

/** So sánh tự nhiên: "img2" đứng trước "img10". */
export const naturalCompare = (a: string, b: string): number => collator.compare(a, b)

export const isImageFileName = (name: string): boolean => {
  const dot = name.lastIndexOf('.')
  return dot > 0 && IMAGE_EXTENSIONS.includes(name.slice(dot + 1).toLowerCase())
}

/** Giữ tên tệp ảnh (không phân biệt hoa/thường đuôi) và sắp xếp tự nhiên. */
export function filterImageFiles(names: readonly string[]): string[] {
  return names.filter(isImageFileName).sort(naturalCompare)
}

export interface RehypeImageGalleryOptions {
  idPrefix?: string
}

export default function rehypeImageGallery(options?: RehypeImageGalleryOptions): (tree: unknown) => void

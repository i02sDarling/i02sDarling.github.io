/**
 * 正文开头的 `> metadata:` 块（Astro 站点视图层）。
 * 纯解析逻辑在 `../shared/metadata.ts`（与 ip-studio 共用）。
 */
import { parseMetadataBlock } from '../shared/metadata.ts'

export {
  parseMetadataBlock,
  stripMetadataBlock,
  type ParsedMetadataBlock,
  type PostMetadata,
} from '../shared/metadata.ts'

interface PostLike {
  id: string
  body?: string
  data: Record<string, unknown>
}

export interface PostDataView {
  title: string
  date: string
  updated?: string
  slug: string
  description: string
  tags: string[]
  group: string
  /** 封面图地址；空 = 不显示 */
  cover: string
  public: boolean
  /** 软删除：true = 不进列表、不生成页面 */
  deleted: boolean
  /** 长文自动分段分隔：true = 连续纯正文每 2 段插一条轻分隔线 */
  breaks: boolean
}

/**
 * front-matter + metadata 块合并后的数据（块优先）。
 * `slug` 兜底顺序：块 → front-matter → 文件名（Astro 的 post.id）。
 */
export function resolvePostData(post: PostLike): PostDataView {
  const block = parseMetadataBlock(post.body ?? '').metadata
  const data = post.data as Partial<PostDataView>

  return {
    title: block.title || data.title || post.id,
    date: block.date || data.date || '',
    // updated 写了空值 = 明确清空，不能退回 front-matter 的旧值
    updated: 'updated' in block ? block.updated : data.updated,
    slug: block.slug || data.slug || post.id,
    description: 'description' in block ? (block.description ?? '') : (data.description ?? ''),
    tags: 'tags' in block ? (block.tags ?? []) : (data.tags ?? []),
    group: 'group' in block ? (block.group ?? '') : (data.group ?? ''),
    cover: 'cover' in block ? (block.cover ?? '') : (data.cover ?? ''),
    public: 'public' in block ? Boolean(block.public) : Boolean(data.public),
    deleted: 'deleted' in block ? Boolean(block.deleted) : Boolean(data.deleted),
    breaks: 'breaks' in block ? Boolean(block.breaks) : Boolean(data.breaks),
  }
}

/** 文章实际使用的 URL slug */
export function postSlug(post: PostLike): string {
  return resolvePostData(post).slug
}

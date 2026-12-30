import type { PageMeta, PaginationQuery } from "@arya-hms/shared";

/** Return this from a handler to send `meta` alongside a list: { success, data: items, meta }. */
export class Page<T> {
  constructor(
    readonly items: T[],
    readonly meta: PageMeta,
  ) {}

  static of<T>(items: T[], total: number, query: Pick<PaginationQuery, "page" | "pageSize">): Page<T> {
    return new Page(items, {
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    });
  }
}

export const skipTake = (q: Pick<PaginationQuery, "page" | "pageSize">) => ({
  skip: (q.page - 1) * q.pageSize,
  take: q.pageSize,
});

import {pgTable,text,timestamp,integer,index} from 'drizzle-orm/pg-core';

// Research sources are deliberately separate from the authoritative product catalog.
export const releaseResearchRunsTable=pgTable('release_research_runs',{
  day:text('day').primaryKey(),
  attemptId:text('attempt_id').notNull(),
  status:text('status').notNull(),
  startedAt:timestamp('started_at',{withTimezone:true}).notNull().defaultNow(),
  finishedAt:timestamp('finished_at',{withTimezone:true}),
  queriesCompleted:integer('queries_completed').notNull().default(0),
  queriesTotal:integer('queries_total').notNull().default(14),
  findingsAdded:integer('findings_added').notNull().default(0),
  productsPublished:integer('products_published').notNull().default(0),
  errors:text('errors').array().notNull().default([]),
});
export const releaseResearchFindingsTable=pgTable('release_research_findings',{
  id:text('id').primaryKey(),
  url:text('url').notNull().unique(),
  title:text('title').notNull(),
  summary:text('summary').notNull(),
  sourceImageUrl:text('source_image_url'),
  categories:text('categories').array().notNull(),
  scopes:text('scopes').array().notNull(),
  status:text('status').notNull().default('pending'),
  publishedItemId:text('published_item_id'),
  publishedCategory:text('published_category'),
  discoveredAt:timestamp('discovered_at',{withTimezone:true}).notNull().defaultNow(),
  lastSeenAt:timestamp('last_seen_at',{withTimezone:true}).notNull().defaultNow(),
  reviewedAt:timestamp('reviewed_at',{withTimezone:true}),
  reviewedBy:text('reviewed_by'),
},table=>[index('release_research_findings_status_discovered_idx').on(table.status,table.discoveredAt)]);

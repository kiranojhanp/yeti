import { sampleSchema } from "./sample";

export interface PlaygroundExample {
  id: string;
  name: string;
  blurb: string;
  source: string;
}

export const EXAMPLES: PlaygroundExample[] = [
  {
    id: "minimal",
    name: "Minimal",
    blurb: "One entity, primary key, unique, nullable",
    source: `# Start with a single table.
namespace app:
  entity users:
    id: serial @pk
    email: text! @unique
    name: text?
`,
  },
  {
    id: "blog",
    name: "Blog",
    blurb: "Relations, nested partials, enums, and a view",
    source: `namespace blog:
  /// Reusable audit columns.
  partial timestamps:
    created_at: timestamp! @default(now())
    updated_at: timestamp! @updated_at

  partial publishable:
    ~timestamps
    published_at: timestamp?

  entity users:
    id: serial @pk
    email: varchar(255)! @unique @email
    name: varchar(80)! @length(2, 80)
    bio: text @note('Optional profile bio')
    posts: posts[]
    comments: comments[]
    ~timestamps

  entity posts @index(author_id, created_at, sort: desc):
    id: serial @pk
    author_id: integer! @fk(> users.id, onDelete: cascade)
    author: users
    title: varchar(200)! @length(4, 200)
    slug: varchar(120)! @unique @regex('^[a-z0-9-]+$')
    body: text
    status: post_status! @default('draft')
    tags: tags[]
    comments: comments[]
    ~publishable

  entity comments:
    id: serial @pk
    post_id: integer! @fk(> posts.id, onDelete: cascade)
    author_id: integer! @fk(> users.id, onDelete: cascade)
    post: posts
    author: users
    body: text! @length(1, 2000)
    created_at: timestamp! @default(now())

  entity tags:
    id: serial @pk
    name: varchar(64)! @unique @length(1, 64)
    posts: posts[]

  view published_posts:
    sql('''
      SELECT id, title, published_at
        FROM blog.posts
       WHERE status = 'published'
    ''')
    id: integer!
    title: varchar(200)!
    published_at: timestamp!

  enum post_status:
    draft
    in_review @map('review')
    published
    archived @note('Hidden from public views')
`,
  },
  {
    id: "shop",
    name: "Shop",
    blurb: "Composite keys, composite FK, checks, and metadata",
    source: `namespace shop:
  type money = numeric(12, 2)

  entity regions:
    code: varchar(8)! @pk
    name: varchar(80)!

  entity warehouses:
    region_code: varchar(8)! @fk(> regions.code, onDelete: restrict)
    code: varchar(16)!
    name: varchar(80)!
    @primary_key(region_code, code, name: 'warehouses_pkey')

  entity customers:
    id: serial @pk
    email: varchar(255)! @unique(name: 'customers_email_key') @email
    name: varchar(120)! @length(2, 120)
    phone: varchar(32) @phone
    orders: orders[] @relation('OrderCustomer', <)

  entity products @index(category, name, name: 'products_category_name_idx', type: btree):
    id: serial @pk
    sku: varchar(40)! @unique(map: 'products_sku_key') @regex('^[A-Z0-9-]+$')
    name: varchar(160)! @length(2, 160)
    category: varchar(80)! @index(name: 'products_category_idx')
    price: money! @gte(0)
    active: boolean! @default(true)
    description: text? @db.Text

  entity orders @index(customer_id, placed_at, sort: desc) @check('total >= 0', name: 'orders_total_nonnegative'):
    id: serial @pk
    customer_id: integer!
    customer: customers @relation('OrderCustomer', >, from: customer_id, references: id, map: 'orders_customer_fk')
    warehouse_region: varchar(8)!
    warehouse_code: varchar(16)!
    status: order_status! @default('pending')
    total: money! @default(0) @gte(0)
    placed_at: timestamp! @default(now())
    items: order_items[]

  entity order_items @primary_key(order_id, product_id, name: 'order_items_pkey'):
    order_id: integer! @fk(> orders.id, onDelete: cascade)
    product_id: integer! @fk(> products.id, onDelete: restrict)
    quantity: integer! @default(1) @gte(1)
    unit_price: money! @gt(0)
    order: orders
    product: products

  view order_totals:
    sql('''
      SELECT order_id, SUM(quantity * unit_price) AS total
        FROM shop.order_items
       GROUP BY order_id
    ''')
    order_id: integer!
    total: numeric(12, 2)!

  ref OrderCustomer: orders.customer_id > customers.id [onDelete: cascade, map: 'orders_customer_fk']

  ref OrderWarehouse: orders.(warehouse_region, warehouse_code) > warehouses.(region_code, code) [onDelete: restrict, name: 'orders_warehouse_fk']

  enum order_status:
    pending
    paid
    shipped
    cancelled @note('Stock has been released')
`,
  },
  {
    id: "saas",
    name: "SaaS",
    blurb: "Self-relations, through joins, lifecycle metadata",
    source: `namespace saas:
  partial audit:
    created_at: timestamp! @default(now())
    updated_at: timestamp! @updated_at @on_update(now())

  partial soft_delete:
    deleted_at: timestamp @null
    ~audit

  entity organizations @map('orgs'):
    id: serial @pk
    slug: varchar(64)! @unique @regex('^[a-z0-9-]+$')
    name: varchar(120)! @length(2, 120)
    plan: plan! @default('free')
    api_key: varchar(64)! @on_create(nanoid())
    users: users[]
    projects: projects[]
    ~soft_delete

  entity users @unique(organization_id, email, name: 'users_org_email_key'):
    id: serial @pk
    organization_id: integer! @fk(> organizations.id, onDelete: cascade)
    organization: organizations
    email: varchar(255) @not_null @email
    display_name: varchar(120)! @map('name') @renamed_from('username') @length(2, 120) @trim
    manager_id: integer? @fk(> users.id, onDelete: set_null)
    manager: users @relation('UserManager', >, from: manager_id, references: id)
    reports: users[] @relation('UserManager', <)
    projects: projects[] @relation('ProjectMembers', <>, through: memberships)
    ~soft_delete

  entity projects @index(organization_id, name):
    id: serial @pk
    organization_id: integer! @fk(> organizations.id, onDelete: cascade)
    organization: organizations
    name: varchar(120)!
    members: users[] @relation('ProjectMembers', <>, through: memberships)
    ~soft_delete

  entity memberships @primary_key(user_id, project_id):
    user_id: integer! @fk(> users.id, onDelete: cascade)
    project_id: integer! @fk(> projects.id, onDelete: cascade)
    role: member_role! @default('member')
    user: users
    project: projects

  enum plan:
    free
    pro
    enterprise

  enum member_role:
    owner
    admin
    member @map('MEMBER')
`,
  },
  {
    id: "analytics",
    name: "Analytics",
    blurb: "Multiple namespaces, arrays, native types, quoted names",
    source: `namespace raw:
  entity events @map('event_log') @note('Raw append-only event log') @index(payload, name: 'events_payload_gin', type: gin) @index(name, occurred_at, name: 'events_name_time_idx', length: 12, clustered: false) @check('latency_ms >= 0', name: 'events_latency_nonnegative'):
    id: bigserial @pk
    name: varchar(80)! @map('event_name')
    user_id: integer?
    session_id: uuid! @default(dbgenerated('gen_random_uuid()')) @db.Uuid
    payload: jsonb! @db.JsonB
    tags: text[] @db.Text
    occurred_at: timestamp! @default(now()) @db.Timestamptz(3)
    latency_ms: integer @gte(0) @lte(60000)

  entity "audit log" @map('audit_log'):
    id: bigserial @pk
    "event type": varchar(40)! @map('event_type')
    event_id: bigint! @fk(> raw.events.id, onDelete: cascade)
    changed_at: timestamp! @default(now())

namespace reporting:
  entity event_stats @index(day, event_id, name: 'event_stats_day_event_idx') @check('total >= 0', name: 'event_stats_total_nonnegative'):
    id: bigserial @pk
    event_id: bigint! @fk(> raw.events.id, onDelete: cascade)
    day: date!
    total: bigint! @default(0) @renamed_from('event_count')

  view archived_events @map('archived_events_v'):
    id: bigint!
    name: varchar(80)!
    occurred_at: timestamp!
`,
  },
  {
    id: "indexes",
    name: "Indexes",
    blurb: "Per-column sort, expressions, partial and full-text indexes",
    source: `namespace app:
  entity articles @index(author_id: desc, published_at: desc, name: 'articles_author_time_idx') @index(lower(title), name: 'articles_title_lower_idx') @index(status, where: 'status is not null', name: 'articles_status_idx') @index(body, fulltext: true, language: 'english', name: 'articles_body_fts_idx'):
    id: serial @pk
    author_id: integer!
    title: varchar(200)!
    body: text
    status: varchar(20)!
    published_at: timestamp
`,
  },
  {
    id: "kitchen-sink",
    name: "Kitchen sink",
    blurb: "Every language feature in one schema",
    source: sampleSchema,
  },
];

export const DEFAULT_EXAMPLE = EXAMPLES[0]!;

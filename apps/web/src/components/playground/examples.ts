import { sampleSchema } from "./sample";

export interface PlaygroundExample {
  id: string;
  name: string;
  blurb: string;
  source: string;
}

export const EXAMPLES: PlaygroundExample[] = [
  {
    id: "kitchen-sink",
    name: "Kitchen sink",
    blurb: "Every language feature in one schema",
    source: sampleSchema,
  },
  {
    id: "blog",
    name: "Blog",
    blurb: "Users, posts, comments, tags, and a view",
    source: `namespace blog:
  partial timestamps:
    created_at: timestamp! @default(now())
    updated_at: timestamp! @updated_at

  entity users:
    id: serial @pk
    email: varchar(255)! @unique @email
    name: varchar(80)!
    ~timestamps

  entity posts @index(author_id, created_at, sort: desc):
    id: serial @pk
    author_id: integer! @fk(> users.id, onDelete: cascade)
    title: varchar(200)!
    body: text
    status: post_status! @default('draft')
    ~timestamps

  entity comments:
    id: serial @pk
    post_id: integer! @fk(> posts.id, onDelete: cascade)
    author_id: integer! @fk(> users.id, onDelete: cascade)
    body: text!
    created_at: timestamp! @default(now())

  view published_posts:
    sql('''
      SELECT id, title, created_at
        FROM blog.posts
       WHERE status = 'published'
    ''')
    id: integer!
    title: varchar(200)!
    created_at: timestamp!

  enum post_status:
    draft
    published
    archived
`,
  },
  {
    id: "shop",
    name: "Shop",
    blurb: "Customers, catalog, orders, and totals",
    source: `namespace shop:
  type money = numeric(12, 2)

  entity customers:
    id: serial @pk
    email: varchar(255)! @unique @email
    name: varchar(120)!

  entity products @index(category, name):
    id: serial @pk
    sku: varchar(40)! @unique
    name: varchar(160)!
    category: varchar(80)!
    price: money!
    active: boolean! @default(true)

  entity orders @index(customer_id, placed_at, sort: desc):
    id: serial @pk
    customer_id: integer! @fk(> customers.id, onDelete: cascade)
    status: order_status! @default('pending')
    total: money! @default(0)
    placed_at: timestamp! @default(now())

  entity order_items @primary_key(order_id, product_id):
    order_id: integer! @fk(> orders.id, onDelete: cascade)
    product_id: integer! @fk(> products.id, onDelete: restrict)
    quantity: integer! @default(1)
    unit_price: money!

  view order_totals:
    sql('''
      SELECT order_id, SUM(quantity * unit_price) AS total
        FROM shop.order_items
       GROUP BY order_id
    ''')
    order_id: integer!
    total: numeric(12, 2)!

  enum order_status:
    pending
    paid
    shipped
    cancelled
`,
  },
  {
    id: "saas",
    name: "SaaS",
    blurb: "Organizations, members, and projects",
    source: `namespace saas:
  partial audit:
    created_at: timestamp! @default(now())
    updated_at: timestamp! @updated_at

  entity organizations:
    id: serial @pk
    slug: varchar(64)! @unique
    name: varchar(120)!
    plan: plan! @default('free')
    ~audit

  entity users @unique(organization_id, email):
    id: serial @pk
    organization_id: integer! @fk(> organizations.id, onDelete: cascade)
    email: varchar(255)! @email
    role: member_role! @default('member')
    ~audit

  entity projects @index(organization_id, name):
    id: serial @pk
    organization_id: integer! @fk(> organizations.id, onDelete: cascade)
    name: varchar(120)!
    archived: boolean! @default(false)
    ~audit

  enum plan:
    free
    pro
    enterprise

  enum member_role:
    owner
    admin
    member
`,
  },
  {
    id: "analytics",
    name: "Analytics",
    blurb: "Events, sessions, and a rollup view",
    source: `namespace analytics:
  entity events @index(occurred_at, sort: desc) @index(name, occurred_at):
    id: bigserial @pk
    name: varchar(80)!
    user_id: integer
    properties: jsonb
    occurred_at: timestamp! @default(now())

  entity sessions:
    id: uuid! @pk
    user_id: integer
    started_at: timestamp! @default(now())
    ended_at: timestamp

  view daily_events:
    sql('''
      SELECT name, DATE(occurred_at) AS day, COUNT(*) AS total
        FROM analytics.events
       GROUP BY name, DATE(occurred_at)
    ''')
    name: varchar(80)!
    day: date!
    total: bigint!
`,
  },
  {
    id: "minimal",
    name: "Minimal",
    blurb: "The smallest useful schema",
    source: `namespace app:
  entity users:
    id: serial @pk
    email: text! @unique
`,
  },
];

export const DEFAULT_EXAMPLE = EXAMPLES[0]!;

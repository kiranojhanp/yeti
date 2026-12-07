export const sampleSchema = `/// Kitchen-sink example.
namespace app:
  /// Reusable slug type.
  type slug = varchar(120)

  /// Mailing address stored as a PostgreSQL composite.
  type address:
    street: text!
    city: text!
    postal_code: varchar(16)

  /// Shared audit columns.
  partial timestamps:
    created_at: timestamp! @default(now()) @db.Timestamptz(3)
    updated_at: timestamp! @updated_at @on_update(now())

  /// Application users.
  entity users @map('app_users') @index(created_at, name: 'users_created_idx', sort: desc) @check('age >= 0', name: 'users_age_nonnegative'):
    id: integer @pk @default(autoincrement())
    email: varchar(255) @not_null @unique(name: 'users_email_key') @email
    name: varchar(80)! @map('display_name') @renamed_from('full_name') @length(2, 80) @trim
    handle: slug! @unique(name: 'users_handle_key') @startsWith('@')
    role: role! @default('member')
    external_id: uuid @db.Uuid @on_create(uuid())
    api_token: uuid! @default(dbgenerated('gen_random_uuid()')) @db.Uuid @uuid
    website: varchar(255) @url
    age: integer @gte(0) @lte(120)
    score: integer @gt(0) @lt(100)
    phone: varchar(32) @phone
    nickname: varchar(40) @lower
    slogan: varchar(120) @upper
    invite_code: varchar(32) @contains('_')
    suffix_code: varchar(32) @endsWith('!')
    birthday: date @date
    meeting_at: time @time
    scheduled_at: datetime @datetime
    metadata: jsonb @db.JsonB
    home: address

    # A multiline note survives parsing and formatting.
    bio: text @null @note('''
      Free-form biography.
      Shown on the profile page.
    ''')

    ~timestamps

    posts: posts[] @relation('PostAuthor', <)

  /// Blog posts.
  entity posts @unique(author_id, title, name: 'posts_author_title_key') @index(author_id: desc, published_at: desc, name: 'posts_author_time_idx') @index(lower(title), name: 'posts_title_lower_idx') @index(published_at, where: 'published_at is not null', name: 'posts_published_live_idx') @index(body, fulltext: true, language: 'english', name: 'posts_body_fts_idx'):
    id: integer @pk @default(autoincrement())
    author_id: integer! @fk(> users.id, onDelete: cascade)
    author: users @relation('PostAuthor', >, from: author_id, references: id, map: 'posts_author_fk')
    title: varchar(200)! @length(4, 200)
    body: text
    published_at: timestamp @index(name: 'posts_published_idx', sort: desc)
    tags: tags[]
    ~timestamps

  entity tags:
    id: integer @pk @default(autoincrement())
    name: varchar(64)! @unique(name: 'tags_name_key') @length(1, 64)
    posts: posts[]

  entity regions:
    code: varchar(8)! @pk
    name: varchar(80)!

  entity warehouses:
    region_code: varchar(8)! @fk(> regions.code)
    code: varchar(16)!
    @primary_key(region_code, code)

  entity shipments:
    id: integer @pk @default(autoincrement())
    region_code: varchar(8)!
    warehouse_code: varchar(16)!
    carrier: varchar(80)!
    @fk((region_code, warehouse_code), > warehouses.(region_code, code), onDelete: restrict)

  /// Additional validation checks.
  entity validations:
    id: integer @pk @default(autoincrement())
    status: text @in('active', 'disabled')
    legacy_status: text @notIn('banned', 'deleted')
    rank: integer @between(1, 10)
    min_score: integer @min(0) @max(100)
    score: integer @positive @int @multipleOf(5)
    labels: text[] @minItems(1) @maxItems(10) @nonEmpty
    birthday: date @past
    starts_on: date @beforeDate('2030-01-01')
    ends_on: date @afterDate('2020-01-01')
    active_on: date @pastOrPresent
    expires_on: date @futureOrPresent
    finish: date @afterField('birthday')
    started: date @beforeField('finish')
    slug: text @slug
    host: text @hostname
    ip: text @ipv4
    ip6: text @ipv6
    token: text @base64
    hex_value: text @hex
    version: text @semver
    json_text: text @json
    nickname: text @notBlank @noWhitespace @lowercase
    code: text @equals('X') @uppercase
    password: text
    confirm_password: text @equalsField('password')
    reason: text @requiredIf('status', 'disabled')
    phone: text @exactlyOneOf('phone', 'email')
    email: text
    backup: text @atLeastOneOf('phone', 'email')
    compare_rank: integer @compareField('rank', '>=')
    price: integer @check('price >= 0')

  /// Published posts, exposed as a read-only view.
  view published_posts:
    sql('''
      SELECT id, title, published_at
        FROM app.posts
       WHERE published_at IS NOT NULL
    ''')
    id: integer!
    title: varchar(200)!
    published_at: timestamp

  /// An existing view that Yeti should not create.
  view existing_roles @map('existing_roles_v'):
    id: integer!
    role: role!

  /// Access roles.
  enum role:
    member
    editor
    admin @map('ADMIN') @note('Full access')
`;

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
    created_at: timestamp! @default(now())
    updated_at: timestamp! @updated_at

  /// Application users.
  entity users @index(created_at, name: 'users_created_idx', sort: desc):
    id: integer @pk @default(autoincrement())
    email: varchar(255)! @unique(name: 'users_email_key') @email
    name: varchar(80)! @length(2, 80) @trim
    handle: slug! @unique(name: 'users_handle_key')
    role: role! @default('member')
    external_id: uuid @db.Uuid @on_create(uuid())
    home: address

    # A multiline note survives parsing and formatting.
    bio: text @note('''
      Free-form biography.
      Shown on the profile page.
    ''')

    ~timestamps

    posts: posts[] @relation('PostAuthor', <)

  /// Blog posts.
  entity posts @unique(author_id, title, name: 'posts_author_title_key'):
    id: integer @pk @default(autoincrement())
    author_id: integer! @fk(> users.id, onDelete: cascade)
    author: users @relation('PostAuthor', >, from: author_id, references: id)
    title: varchar(200)!
    body: text
    published_at: timestamp @index(name: 'posts_published_idx', sort: desc)
    tags: tags[] @relation('PostTags', <>)
    ~timestamps

  entity tags:
    id: integer @pk @default(autoincrement())
    name: varchar(64)! @unique(name: 'tags_name_key') @length(1, 64)
    posts: posts[] @relation('PostTags', <>)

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

  /// Access roles.
  enum role:
    member
    editor
    admin @map('ADMIN') @note('Full access')
`;

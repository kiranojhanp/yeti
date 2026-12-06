export const sampleSchema = `namespace app:
  entity users:
    id: serial @pk
    email: varchar(255)! @unique @note('Login email')
    name: varchar(120)!
    role: role! @default('member')
    active: boolean! @default(true)
    created_at: timestamp! @default(now())

  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id, onDelete: cascade)
    title: varchar(200)!
    body: text
    published_at: timestamp
    created_at: timestamp! @default(now()) @index

  entity tags:
    id: serial @pk
    name: varchar(64)! @unique

  entity post_tags @primary_key(post_id, tag_id):
    post_id: integer! @fk(> posts.id, onDelete: cascade)
    tag_id: integer! @fk(> tags.id, onDelete: cascade)

  enum role:
    member
    editor
    admin
`;

/**
 * Bảng trung gian `movie_genres`: quan hệ nhiều-nhiều giữa `movies` và `genres`.
 *
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.schema.createTable('movie_genres', (t) => {
    t.uuid('movie_id')
      .notNullable()
      .references('id')
      .inTable('movies')
      .onDelete('CASCADE')
      .withKeyName('fk_movie_genres_movie_id');
    t.uuid('genre_id')
      .notNullable()
      .references('id')
      .inTable('genres')
      .onDelete('RESTRICT')
      .withKeyName('fk_movie_genres_genre_id');
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    t.primary(['movie_id', 'genre_id'], { constraintName: 'pk_movie_genres' });
    t.index(['genre_id'], 'idx_movie_genres_genre_id');
  });
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  await knex.schema.dropTable('movie_genres');
}

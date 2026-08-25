"""Throwaway helper for manually testing the recommendation endpoints.

Creates a handful of worlds prefixed with SEED_PREFIX, gives them different
amounts of engagement, and prints what the ranking should look like. Run with
--clean to remove everything it created.

    docker compose exec -T backend python seed_recommendations.py
    docker compose exec -T backend python seed_recommendations.py --clean
"""

import sys

from database import database

SEED_PREFIX = "SEED "

WORLDS = [
    ("SEED Neon Alley", "Cyberpunk", ["noir", "city", "rain"], 500, 8, 3),
    ("SEED Chrome Ward", "Cyberpunk", ["noir", "city"], 120, 2, 0),
    ("SEED Rust Harbour", "Cyberpunk", ["city"], 40, 0, 1),
    ("SEED Green Vale", "Fantasy", ["forest", "elves"], 900, 0, 0),
    ("SEED Ember Peak", "Fantasy", ["forest"], 10, 1, 0),
]


def clean(cursor):
    cursor.execute(
        "DELETE FROM worlds_likes WHERE world_id IN "
        "(SELECT world_id FROM worlds WHERE name LIKE %s)",
        (SEED_PREFIX + "%",),
    )
    cursor.execute(
        "DELETE FROM worlds_comments WHERE world_id IN "
        "(SELECT world_id FROM worlds WHERE name LIKE %s)",
        (SEED_PREFIX + "%",),
    )
    cursor.execute("DELETE FROM worlds WHERE name LIKE %s", (SEED_PREFIX + "%",))
    return cursor.rowcount


def seed(cursor):
    cursor.execute("SELECT user_id FROM users ORDER BY user_id")
    user_ids = [row["user_id"] for row in cursor.fetchall()]
    if not user_ids:
        raise SystemExit("No users in the database, register one first.")
    owner = user_ids[0]

    created = []
    for name, genre, tags, views, likes, comments in WORLDS:
        cursor.execute(
            """
            INSERT INTO worlds (name, description, genre, tags, image_url,
                                is_private, creator_id, views)
            VALUES (%s, %s, %s, %s, '', FALSE, %s, %s)
            RETURNING world_id;
            """,
            (name, f"Seed world for testing: {name}", genre,
             database.to_jsonb(tags), owner, views),
        )
        world_id = cursor.fetchone()["world_id"]
        created.append((world_id, name, views, likes, comments))

        for user_id in user_ids[:likes]:
            cursor.execute(
                "INSERT INTO worlds_likes (world_id, user_id) VALUES (%s, %s) "
                "ON CONFLICT DO NOTHING",
                (world_id, user_id),
            )
        for i in range(comments):
            cursor.execute(
                "INSERT INTO worlds_comments (world_id, user_id, comment) "
                "VALUES (%s, %s, %s)",
                (world_id, owner, f"Seed comment {i + 1}"),
            )

    return created


def main():
    with database.get_db() as conn:
        with conn.cursor() as cursor:
            removed = clean(cursor)

            if "--clean" in sys.argv:
                conn.commit()
                print(f"Removed {removed} seed worlds.")
                return

            created = seed(cursor)
            conn.commit()

            print("Created:")
            for world_id, name, views, likes, comments in created:
                print(f"  id={world_id:<4} views={views:<4} likes={likes} "
                      f"comments={comments}  {name}")

            print()
            print("Expected trending order (engagement beats raw views):")
            print("  1. SEED Neon Alley    500 views + 8 likes + 3 comments")
            print("  2. SEED Chrome Ward   120 views + 2 likes")
            print("  3. SEED Green Vale    900 views but no engagement")
            print("  4. SEED Rust Harbour / SEED Ember Peak")
            print()
            neon = created[0][0]
            print(f"Try:  /recommendations/trending")
            print(f"      /recommendations/similar/{neon}"
                  f"   (should return the two other Cyberpunk worlds, not Fantasy)")


if __name__ == "__main__":
    main()

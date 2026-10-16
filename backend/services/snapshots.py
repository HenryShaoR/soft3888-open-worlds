"""Attachment snapshot operations shared by editing, review and revert."""


def image_hashes(cursor, entity_id, version):
    cursor.execute(
        "SELECT image_hash FROM entities_images WHERE entity_id = %s AND version = "
        "(SELECT MAX(version) FROM entity_image_sets WHERE entity_id = %s AND version <= %s) "
        "ORDER BY entity_image_id;", (entity_id, entity_id, version),
    )
    return [row["image_hash"] for row in cursor.fetchall()]


def replace_image_set(cursor, entity_id, version, hashes):
    cursor.execute("INSERT INTO entity_image_sets VALUES (%s, %s) ON CONFLICT DO NOTHING;", (entity_id, version))
    cursor.execute("DELETE FROM entities_images WHERE entity_id = %s AND version = %s;", (entity_id, version))
    for image_hash in dict.fromkeys(hashes):
        cursor.execute("INSERT INTO entities_images (entity_id, version, image_hash) VALUES (%s, %s, %s);", (entity_id, version, image_hash))

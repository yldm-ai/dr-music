#pragma once
#include "common.h"
#include <optional>
#include <vector>
// Tag editing: reads and writes a song's text tags and embedded front cover with TagLib. A write never
// touches the original in place: the file is copied, the copy is tagged and saved, and the copy is
// renamed over the original (replace_file), so a playing track keeps playing and a failed save leaves
// the original untouched.
namespace dr {
/** Editable fields: page name → TagLib property key. */
struct TagField { const char *name, *key; bool multiline = false; };
const std::vector<TagField> &tag_fields();
/** A new embedded front cover: a validated JPEG or PNG. */
struct CoverPicture { std::string bytes, mime; };
/** An image file chosen as a cover; throws unless it is a JPEG / PNG that decodes. */
CoverPicture load_cover_picture(const fs::path &file);
/** The same check for image bytes (a cover downloaded from a provider). */
CoverPicture cover_picture(std::string bytes);
/** {fields: {title, artist, …}, cover: bool} of the file's tags; values joined with " / " like the library. */
Json read_tags(const fs::path &file);
/** What to change: `fields` maps a field name to its new text (empty = remove the tag); fields left out are
 *  kept. `cover`: nullopt keeps the pictures, an empty picture removes them, otherwise it becomes the
 *  only (front) picture. Throws a user-facing message when nothing could be written. */
struct TagEdit { Json fields = Json::object(); std::optional<CoverPicture> cover; };
/** Checks names, lengths and number formats; throws on invalid input. */
void validate_tag_edit(const TagEdit &edit);
void write_tags(const fs::path &file, const TagEdit &edit);
}

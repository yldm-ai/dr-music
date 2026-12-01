#include "tag_editor.h"
#include "cover.h"
#include <fileref.h>
#include <tpropertymap.h>
#include <tvariant.h>
#include <algorithm>
#include <set>
namespace dr {
namespace {
constexpr size_t max_text = 1024, max_multiline = 8192, max_cover = 16 * 1024 * 1024;
// Several values of these tags are shown joined with " / " (as the library does) and written back as a list.
const std::set<std::string> list_fields{"artist", "albumArtist", "composer", "genre"};
TagLib::String tag_string(const std::string &text) { return TagLib::String(text, TagLib::String::UTF8); }
TagLib::StringList split_values(const std::string &text, bool list) {
    TagLib::StringList values;
    if (!list) { values.append(tag_string(text)); return values; }
    size_t start = 0;
    while (true) {
        const auto end = text.find(" / ", start);
        auto part = text.substr(start, end == std::string::npos ? std::string::npos : end - start);
        part.erase(0, part.find_first_not_of(' ')); part.erase(part.find_last_not_of(' ') + 1);
        if (!part.empty()) values.append(tag_string(part));
        if (end == std::string::npos) break;
        start = end + 3;
    }
    return values;
}
bool digits(std::string_view text, size_t min, size_t max) {
    return text.size() >= min && text.size() <= max && std::all_of(text.begin(), text.end(), [](unsigned char c) { return c >= '0' && c <= '9'; });
}
/** "3" or "3/12" (number / total). */
bool position_text(const std::string &text) {
    const auto slash = text.find('/');
    if (slash == std::string::npos) return digits(text, 1, 4);
    return digits(std::string_view(text).substr(0, slash), 1, 4) && digits(std::string_view(text).substr(slash + 1), 1, 4);
}
const TagField *field_named(const std::string &name) {
    for (const auto &field : tag_fields()) if (name == field.name) return &field;
    return nullptr;
}
/** Deletes the edited copy unless it was renamed over the original. */
struct TemporaryFile {
    fs::path path;
    ~TemporaryFile() { if (!path.empty()) { SetFileAttributesW(path.c_str(), FILE_ATTRIBUTE_NORMAL); DeleteFileW(path.c_str()); } }
};
}
const std::vector<TagField> &tag_fields() {
    static const std::vector<TagField> fields{
        {"title", "TITLE"}, {"artist", "ARTIST"}, {"album", "ALBUM"}, {"albumArtist", "ALBUMARTIST"},
        {"composer", "COMPOSER"}, {"genre", "GENRE"}, {"year", "DATE"}, {"trackNumber", "TRACKNUMBER"},
        {"discNumber", "DISCNUMBER"}, {"comment", "COMMENT", true},
    };
    return fields;
}
CoverPicture load_cover_picture(const fs::path &file) {
    std::error_code error;
    const auto size = fs::file_size(file, error);
    if (error) throw std::runtime_error("无法读取图片文件");
    if (!size || size > max_cover) throw std::runtime_error("封面图片需小于 16 MB");
    return cover_picture(read_bytes(file, max_cover));
}
CoverPicture cover_picture(std::string bytes) {
    if (bytes.empty() || bytes.size() > max_cover) throw std::runtime_error("封面图片需小于 16 MB");
    std::string mime;
    if (bytes.size() > 3 && bytes.compare(0, 3, "\xff\xd8\xff") == 0) mime = "image/jpeg";
    else if (bytes.size() > 8 && bytes.compare(0, 8, "\x89PNG\r\n\x1a\n") == 0) mime = "image/png";
    else throw std::runtime_error("封面请选择 JPEG 或 PNG 图片");
    if (!decode_cover(bytes)) throw std::runtime_error("图片已损坏或尺寸过大，无法用作封面");
    return {std::move(bytes), std::move(mime)};
}
Json read_tags(const fs::path &file) {
    TagLib::FileRef ref(file.c_str(), false);
    if (ref.isNull()) throw std::runtime_error("无法读取音频标签");
    const auto properties = ref.properties();
    Json fields = Json::object();
    for (const auto &field : tag_fields()) {
        std::string text;
        for (const auto &value : properties.value(field.key)) {
            auto part = value.to8Bit(true);
            if (!field.multiline) { part.erase(0, part.find_first_not_of(" \t")); part.erase(part.find_last_not_of(" \t") + 1); }
            if (part.empty()) continue;
            if (!text.empty()) text += field.multiline ? "\n" : " / ";
            text += part;
        }
        fields[field.name] = text;
    }
    return {{"fields", fields}, {"cover", !ref.complexProperties("PICTURE").isEmpty()}};
}
void validate_tag_edit(const TagEdit &edit) {
    if (!edit.fields.is_object()) throw std::runtime_error("无效的标签内容");
    for (const auto &[name, value] : edit.fields.items()) {
        const auto field = field_named(name);
        if (!field || !value.is_string()) throw std::runtime_error("无效的标签字段");
        const auto &text = value.get_ref<const std::string &>();
        if (text.size() > (field->multiline ? max_multiline : max_text)) throw std::runtime_error("标签内容过长");
        for (const unsigned char c : text)
            if (c < 0x20 && !(field->multiline && (c == '\n' || c == '\r' || c == '\t'))) throw std::runtime_error("标签内容含有无效字符");
        (void)wide(text);
        if (text.empty()) continue;
        if ((name == "trackNumber" || name == "discNumber") && !position_text(text)) throw std::runtime_error(name == "trackNumber" ? "音轨号请填写数字，如 3 或 3/12" : "碟号请填写数字，如 1 或 1/2");
        if (name == "year" && (text.size() > 32 || !digits(std::string_view(text).substr(0, 4), 4, 4))) throw std::runtime_error("年份请以四位数字开头，如 2024 或 2024-05-01");
    }
    if (edit.cover && !edit.cover->bytes.empty() && edit.cover->mime != "image/jpeg" && edit.cover->mime != "image/png") throw std::runtime_error("无效的封面图片");
}
void write_tags(const fs::path &file, const TagEdit &edit) {
    validate_tag_edit(edit);
    const auto attributes = GetFileAttributesW(file.c_str());
    if (attributes == INVALID_FILE_ATTRIBUTES) throw std::runtime_error("文件不存在：" + path_text(file));
    if (attributes & FILE_ATTRIBUTE_READONLY) throw std::runtime_error("文件为只读，无法写入标签：" + path_text(file.filename()));
    // The copy keeps the extension: TagLib picks the format by it. Hidden while it exists, so a crash
    // leaves no stray song for a library scan; the original attributes return before the rename.
    TemporaryFile temporary{file.parent_path() / (L"." + file.stem().wstring() + L".dr-music-" + std::to_wstring(GetCurrentProcessId()) + L"-" + std::to_wstring(GetTickCount64()) + file.extension().wstring())};
    if (!CopyFileW(file.c_str(), temporary.path.c_str(), TRUE)) {
        const auto error = GetLastError();
        throw std::runtime_error(error == ERROR_ACCESS_DENIED ? "没有权限修改此文件所在的文件夹" : error == ERROR_DISK_FULL ? "磁盘空间不足，无法写入标签" : "无法复制音频文件以写入标签");
    }
    SetFileAttributesW(temporary.path.c_str(), (attributes & ~FILE_ATTRIBUTE_NORMAL) | FILE_ATTRIBUTE_HIDDEN);
    {
        TagLib::FileRef ref(temporary.path.c_str(), false);
        if (ref.isNull() || ref.file()->readOnly()) throw std::runtime_error("此格式不支持写入标签");
        if (!edit.fields.empty()) {
            auto properties = ref.properties();
            for (const auto &[name, value] : edit.fields.items()) {
                const auto field = field_named(name);
                const auto &text = value.get_ref<const std::string &>();
                const auto values = split_values(text, list_fields.contains(name));
                if (values.isEmpty()) properties.erase(field->key); else properties.replace(field->key, values);
            }
            const auto rejected = ref.setProperties(properties);
            for (const auto &[name, value] : edit.fields.items()) {
                const auto field = field_named(name);
                if (rejected.contains(field->key) && !value.get_ref<const std::string &>().empty()) throw std::runtime_error("此格式不支持写入「" + std::string(field->key) + "」标签");
            }
        }
        if (edit.cover) {
            TagLib::List<TagLib::VariantMap> pictures;
            if (!edit.cover->bytes.empty()) {
                TagLib::VariantMap picture;
                picture.insert("data", TagLib::ByteVector(edit.cover->bytes.data(), static_cast<unsigned>(edit.cover->bytes.size())));
                picture.insert("mimeType", tag_string(edit.cover->mime));
                picture.insert("pictureType", tag_string("Front Cover"));
                picture.insert("description", tag_string(""));
                pictures.append(picture);
            }
            if (!ref.setComplexProperties("PICTURE", pictures)) throw std::runtime_error("此格式不支持嵌入封面");
        }
        if (!ref.save()) throw std::runtime_error("无法保存标签");
    }
    SetFileAttributesW(temporary.path.c_str(), attributes);
    replace_file(file, temporary.path);
    temporary.path.clear();
}
}

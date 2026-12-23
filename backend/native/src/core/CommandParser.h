#pragma once
#include "core/Document.h"
#include <string>

namespace kadrancad {

struct CommandResult {
    bool ok = true;
    std::string message;
};

// Parses AutoCAD-style one-line commands (LINE, CIRCLE, REC, EXTRUDE, ...) against a Document.
class CommandParser {
public:
    explicit CommandParser(Document& doc) : doc_(doc) {}
    CommandResult execute(const std::string& line);
    static bool parsePoint(const std::string& tok, Point2& out);

private:
    Document& doc_;
};

}  // namespace kadrancad

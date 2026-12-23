#pragma once
#include "core/Document.h"
#include <string>

namespace kadrancad::io {

bool exportStep(const Document& doc, const std::string& path);
bool exportStl(const Document& doc, const std::string& path);
bool importStep(Document& doc, const std::string& path);

}  // namespace kadrancad::io

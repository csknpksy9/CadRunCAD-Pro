#include "core/Document.h"
#include <algorithm>

namespace kadrancad {

void Document::addProfile(const Profile& p) { profiles_.push_back(p); }
void Document::addLine(Point2 a, Point2 b) { lines_.emplace_back(a, b); }

int Document::addBody(const std::string& name, const TopoDS_Shape& s) {
    const int id = nextId_++;
    bodies_.push_back({id, name.empty() ? "Govde" + std::to_string(id) : name, s});
    return id;
}

Body* Document::body(int id) {
    auto it = std::find_if(bodies_.begin(), bodies_.end(), [id](const Body& b) { return b.id == id; });
    return it == bodies_.end() ? nullptr : &*it;
}

bool Document::removeBody(int id) {
    auto it = std::remove_if(bodies_.begin(), bodies_.end(), [id](const Body& b) { return b.id == id; });
    const bool found = it != bodies_.end();
    bodies_.erase(it, bodies_.end());
    return found;
}

void Document::snapshot() {
    history_.push_back({profiles_, lines_, bodies_});
    if (history_.size() > 100) history_.erase(history_.begin());
}

bool Document::undo() {
    if (history_.empty()) return false;
    auto& s = history_.back();
    profiles_ = s.profiles;
    lines_ = s.lines;
    bodies_ = s.bodies;
    history_.pop_back();
    return true;
}

}  // namespace kadrancad

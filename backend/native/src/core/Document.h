#pragma once
#include <TopoDS_Shape.hxx>
#include <optional>
#include <string>
#include <vector>

namespace kadrancad {

struct Point2 { double x = 0, y = 0; };

struct Profile {
    enum class Kind { Polyline, Circle } kind = Kind::Polyline;
    std::vector<Point2> pts;  // closed polyline vertices
    Point2 center;
    double radius = 0;
};

struct Body {
    int id = 0;
    std::string name;
    TopoDS_Shape shape;
};

class Document {
public:
    void addProfile(const Profile& p);
    void addLine(Point2 a, Point2 b);
    const std::vector<Profile>& profiles() const { return profiles_; }
    const std::vector<std::pair<Point2, Point2>>& lines() const { return lines_; }

    int addBody(const std::string& name, const TopoDS_Shape& s);
    Body* body(int id);
    const std::vector<Body>& bodies() const { return bodies_; }
    bool removeBody(int id);

    void snapshot();
    bool undo();

private:
    struct State { std::vector<Profile> profiles; std::vector<std::pair<Point2, Point2>> lines; std::vector<Body> bodies; };
    std::vector<Profile> profiles_;
    std::vector<std::pair<Point2, Point2>> lines_;
    std::vector<Body> bodies_;
    std::vector<State> history_;
    int nextId_ = 1;
};

}  // namespace kadrancad

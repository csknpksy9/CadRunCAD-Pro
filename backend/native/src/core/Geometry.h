#pragma once
#include "core/Document.h"
#include <TopoDS_Face.hxx>

namespace kadrancad::geom {

TopoDS_Face makeFace(const Profile& p);
TopoDS_Shape extrude(const Profile& p, double height);
TopoDS_Shape revolve(const Profile& p, Point2 axisA, Point2 axisB, double angleDeg);
TopoDS_Shape box(double x, double y, double z, double l, double w, double h);
TopoDS_Shape cylinder(double x, double y, double z, double r, double h);
TopoDS_Shape fuse(const TopoDS_Shape& a, const TopoDS_Shape& b);
TopoDS_Shape cut(const TopoDS_Shape& a, const TopoDS_Shape& b);
double volume(const TopoDS_Shape& s);
Profile rectangle(Point2 a, Point2 b);
Profile circle(Point2 c, double r);

}  // namespace kadrancad::geom

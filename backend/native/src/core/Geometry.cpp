#include "core/Geometry.h"

#include <BRepAlgoAPI_Cut.hxx>
#include <BRepAlgoAPI_Fuse.hxx>
#include <BRepBuilderAPI_MakeEdge.hxx>
#include <BRepBuilderAPI_MakeFace.hxx>
#include <BRepBuilderAPI_MakePolygon.hxx>
#include <BRepBuilderAPI_MakeWire.hxx>
#include <BRepGProp.hxx>
#include <BRepPrimAPI_MakeBox.hxx>
#include <BRepPrimAPI_MakeCylinder.hxx>
#include <BRepPrimAPI_MakePrism.hxx>
#include <BRepPrimAPI_MakeRevol.hxx>
#include <GC_MakeCircle.hxx>
#include <GProp_GProps.hxx>
#include <gp_Ax2.hxx>
#include <gp_Circ.hxx>
#include <stdexcept>

namespace kadrancad::geom {

TopoDS_Face makeFace(const Profile& p) {
    if (p.kind == Profile::Kind::Circle) {
        gp_Circ c(gp_Ax2(gp_Pnt(p.center.x, p.center.y, 0), gp::DZ()), p.radius);
        TopoDS_Wire w = BRepBuilderAPI_MakeWire(BRepBuilderAPI_MakeEdge(c).Edge()).Wire();
        return BRepBuilderAPI_MakeFace(w, true).Face();
    }
    if (p.pts.size() < 3) throw std::invalid_argument("Profil en az 3 nokta icermeli");
    BRepBuilderAPI_MakePolygon poly;
    for (const auto& q : p.pts) poly.Add(gp_Pnt(q.x, q.y, 0));
    poly.Close();
    return BRepBuilderAPI_MakeFace(poly.Wire(), true).Face();
}

TopoDS_Shape extrude(const Profile& p, double height) {
    return BRepPrimAPI_MakePrism(makeFace(p), gp_Vec(0, 0, height)).Shape();
}

TopoDS_Shape revolve(const Profile& p, Point2 a, Point2 b, double angleDeg) {
    gp_Ax1 axis(gp_Pnt(a.x, a.y, 0), gp_Dir(b.x - a.x, b.y - a.y, 0));
    return BRepPrimAPI_MakeRevol(makeFace(p), axis, angleDeg * M_PI / 180.0).Shape();
}

TopoDS_Shape box(double x, double y, double z, double l, double w, double h) {
    return BRepPrimAPI_MakeBox(gp_Pnt(x, y, z), l, w, h).Shape();
}

TopoDS_Shape cylinder(double x, double y, double z, double r, double h) {
    return BRepPrimAPI_MakeCylinder(gp_Ax2(gp_Pnt(x, y, z), gp::DZ()), r, h).Shape();
}

TopoDS_Shape fuse(const TopoDS_Shape& a, const TopoDS_Shape& b) { return BRepAlgoAPI_Fuse(a, b).Shape(); }
TopoDS_Shape cut(const TopoDS_Shape& a, const TopoDS_Shape& b) { return BRepAlgoAPI_Cut(a, b).Shape(); }

double volume(const TopoDS_Shape& s) {
    GProp_GProps props;
    BRepGProp::VolumeProperties(s, props);
    return props.Mass();
}

Profile rectangle(Point2 a, Point2 b) {
    Profile p;
    p.pts = {{a.x, a.y}, {b.x, a.y}, {b.x, b.y}, {a.x, b.y}};
    return p;
}

Profile circle(Point2 c, double r) {
    Profile p;
    p.kind = Profile::Kind::Circle;
    p.center = c;
    p.radius = r;
    return p;
}

}  // namespace kadrancad::geom

#include "io/StepIO.h"

#include <BRepMesh_IncrementalMesh.hxx>
#include <BRep_Builder.hxx>
#include <STEPControl_Reader.hxx>
#include <STEPControl_Writer.hxx>
#include <StlAPI_Writer.hxx>
#include <TopoDS_Compound.hxx>

namespace kadrancad::io {

namespace {
TopoDS_Compound compound(const Document& doc) {
    BRep_Builder b;
    TopoDS_Compound c;
    b.MakeCompound(c);
    for (const auto& body : doc.bodies()) b.Add(c, body.shape);
    return c;
}
}  // namespace

bool exportStep(const Document& doc, const std::string& path) {
    if (doc.bodies().empty()) return false;
    STEPControl_Writer w;
    for (const auto& body : doc.bodies())
        if (w.Transfer(body.shape, STEPControl_AsIs) != IFSelect_RetDone) return false;
    return w.Write(path.c_str()) == IFSelect_RetDone;
}

bool exportStl(const Document& doc, const std::string& path) {
    if (doc.bodies().empty()) return false;
    TopoDS_Compound c = compound(doc);
    BRepMesh_IncrementalMesh mesh(c, 0.05, false, 0.3);
    StlAPI_Writer w;
    return w.Write(c, path.c_str());
}

bool importStep(Document& doc, const std::string& path) {
    STEPControl_Reader r;
    if (r.ReadFile(path.c_str()) != IFSelect_RetDone) return false;
    r.TransferRoots();
    for (int i = 1; i <= r.NbShapes(); ++i) doc.addBody("STEP" + std::to_string(i), r.Shape(i));
    return r.NbShapes() > 0;
}

}  // namespace kadrancad::io

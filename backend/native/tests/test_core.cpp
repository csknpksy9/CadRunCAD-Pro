#include <gtest/gtest.h>
#include <cmath>
#include <cstdio>

#include "core/CommandParser.h"
#include "core/Geometry.h"
#include "io/StepIO.h"

using namespace kadrancad;

TEST(Geometry, BoxVolume) {
    EXPECT_NEAR(geom::volume(geom::box(0, 0, 0, 10, 20, 30)), 6000.0, 1e-6);
}

TEST(Geometry, ExtrudeRectangle) {
    auto s = geom::extrude(geom::rectangle({0, 0}, {100, 50}), 10);
    EXPECT_NEAR(geom::volume(s), 50000.0, 1e-6);
}

TEST(Geometry, RevolveMakesCylinder) {
    auto s = geom::revolve(geom::rectangle({0, 0}, {10, 20}), {0, 0}, {0, 1}, 360);
    EXPECT_NEAR(geom::volume(s), M_PI * 100 * 20, 1e-3);
}

TEST(Geometry, SubtractCylinderFromBox) {
    auto s = geom::cut(geom::box(0, 0, 0, 40, 40, 10), geom::cylinder(20, 20, -1, 5, 12));
    EXPECT_NEAR(geom::volume(s), 16000.0 - M_PI * 25 * 10, 1e-3);
}

TEST(Parser, PointParsing) {
    Point2 p;
    EXPECT_TRUE(CommandParser::parsePoint("12.5,-3", p));
    EXPECT_DOUBLE_EQ(p.x, 12.5);
    EXPECT_DOUBLE_EQ(p.y, -3);
    EXPECT_FALSE(CommandParser::parsePoint("abc", p));
}

TEST(Parser, RecExtrudeUnionUndo) {
    Document doc;
    CommandParser cp(doc);
    EXPECT_TRUE(cp.execute("REC 0,0 10,10").ok);
    EXPECT_TRUE(cp.execute("EXTRUDE 10").ok);
    EXPECT_TRUE(cp.execute("BOX 5,0,0 10 10 10").ok);
    EXPECT_TRUE(cp.execute("UNION 1 2").ok);
    ASSERT_EQ(doc.bodies().size(), 1u);
    EXPECT_NEAR(geom::volume(doc.bodies()[0].shape), 1500.0, 1e-3);
    EXPECT_TRUE(cp.execute("UNDO").ok);
    EXPECT_EQ(doc.bodies().size(), 2u);
    EXPECT_FALSE(cp.execute("FOO").ok);
}

TEST(StepIO, RoundTrip) {
    Document doc;
    CommandParser cp(doc);
    cp.execute("CYL 0,0,0 10 20");
    const std::string path = "kadrancad_test_roundtrip.step";
    ASSERT_TRUE(io::exportStep(doc, path));
    Document back;
    ASSERT_TRUE(io::importStep(back, path));
    EXPECT_NEAR(geom::volume(back.bodies()[0].shape), M_PI * 100 * 20, 1e-2);
    std::remove(path.c_str());
}

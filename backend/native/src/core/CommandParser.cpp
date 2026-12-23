#include "core/CommandParser.h"
#include "core/Geometry.h"
#include "io/StepIO.h"

#include <algorithm>
#include <sstream>
#include <vector>

namespace kadrancad {

namespace {
std::vector<std::string> split(const std::string& s) {
    std::istringstream in(s);
    std::vector<std::string> out;
    for (std::string t; in >> t;) out.push_back(t);
    return out;
}
std::string upper(std::string s) {
    std::transform(s.begin(), s.end(), s.begin(), ::toupper);
    return s;
}
bool point3(const std::string& t, double& x, double& y, double& z) {
    char c1, c2;
    std::istringstream in(t);
    return static_cast<bool>(in >> x >> c1 >> y >> c2 >> z) && c1 == ',' && c2 == ',';
}
}  // namespace

bool CommandParser::parsePoint(const std::string& tok, Point2& out) {
    char comma;
    std::istringstream in(tok);
    return static_cast<bool>(in >> out.x >> comma >> out.y) && comma == ',';
}

CommandResult CommandParser::execute(const std::string& line) {
    auto a = split(line);
    if (a.empty()) return {false, "Komut bos"};
    const std::string cmd = upper(a[0]);
    try {
        Point2 p1, p2;
        if ((cmd == "LINE" || cmd == "L") && a.size() == 3 && parsePoint(a[1], p1) && parsePoint(a[2], p2)) {
            doc_.snapshot();
            doc_.addLine(p1, p2);
            return {true, "Cizgi eklendi"};
        }
        if ((cmd == "CIRCLE" || cmd == "C") && a.size() == 3 && parsePoint(a[1], p1)) {
            doc_.snapshot();
            doc_.addProfile(geom::circle(p1, std::stod(a[2])));
            return {true, "Daire eklendi"};
        }
        if ((cmd == "REC" || cmd == "RECTANGLE") && a.size() == 3 && parsePoint(a[1], p1) && parsePoint(a[2], p2)) {
            doc_.snapshot();
            doc_.addProfile(geom::rectangle(p1, p2));
            return {true, "Dikdortgen eklendi"};
        }
        if ((cmd == "EXTRUDE" || cmd == "EXT") && a.size() == 2) {
            if (doc_.profiles().empty()) return {false, "Kapali profil yok"};
            doc_.snapshot();
            int id = doc_.addBody("Extrude", geom::extrude(doc_.profiles().back(), std::stod(a[1])));
            return {true, "Govde " + std::to_string(id) + " olusturuldu"};
        }
        if ((cmd == "REVOLVE" || cmd == "REV") && a.size() == 4 && parsePoint(a[1], p1) && parsePoint(a[2], p2)) {
            if (doc_.profiles().empty()) return {false, "Kapali profil yok"};
            doc_.snapshot();
            int id = doc_.addBody("Revolve", geom::revolve(doc_.profiles().back(), p1, p2, std::stod(a[3])));
            return {true, "Govde " + std::to_string(id) + " olusturuldu"};
        }
        double x, y, z;
        if (cmd == "BOX" && a.size() == 5 && point3(a[1], x, y, z)) {
            doc_.snapshot();
            int id = doc_.addBody("Kutu", geom::box(x, y, z, std::stod(a[2]), std::stod(a[3]), std::stod(a[4])));
            return {true, "Govde " + std::to_string(id) + " olusturuldu"};
        }
        if ((cmd == "CYL" || cmd == "CYLINDER") && a.size() == 4 && point3(a[1], x, y, z)) {
            doc_.snapshot();
            int id = doc_.addBody("Silindir", geom::cylinder(x, y, z, std::stod(a[2]), std::stod(a[3])));
            return {true, "Govde " + std::to_string(id) + " olusturuldu"};
        }
        if ((cmd == "UNION" || cmd == "SUBTRACT" || cmd == "UNI" || cmd == "SU") && a.size() == 3) {
            Body* b1 = doc_.body(std::stoi(a[1]));
            Body* b2 = doc_.body(std::stoi(a[2]));
            if (!b1 || !b2 || b1 == b2) return {false, "Gecersiz govde numarasi"};
            doc_.snapshot();
            const bool uni = cmd[0] == 'U';
            b1->shape = uni ? geom::fuse(b1->shape, b2->shape) : geom::cut(b1->shape, b2->shape);
            doc_.removeBody(std::stoi(a[2]));
            return {true, uni ? "Birlestirildi" : "Cikarildi"};
        }
        if (cmd == "EXPORT" && a.size() == 2) {
            return io::exportStep(doc_, a[1]) ? CommandResult{true, "STEP yazildi: " + a[1]} : CommandResult{false, "STEP yazilamadi"};
        }
        if (cmd == "STLOUT" && a.size() == 2) {
            return io::exportStl(doc_, a[1]) ? CommandResult{true, "STL yazildi: " + a[1]} : CommandResult{false, "STL yazilamadi"};
        }
        if (cmd == "IMPORT" && a.size() == 2) {
            doc_.snapshot();
            return io::importStep(doc_, a[1]) ? CommandResult{true, "STEP okundu"} : CommandResult{false, "STEP okunamadi"};
        }
        if (cmd == "UNDO" || cmd == "U") return {doc_.undo(), "Geri alindi"};
    } catch (const std::exception& e) {
        return {false, std::string("Hata: ") + e.what()};
    }
    return {false, "Bilinmeyen komut veya eksik parametre: " + cmd};
}

}  // namespace kadrancad

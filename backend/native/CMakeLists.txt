cmake_minimum_required(VERSION 3.21)
project(OpenCADNative VERSION 0.1.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_AUTOMOC ON)

find_package(Qt6 REQUIRED COMPONENTS Widgets OpenGLWidgets)
find_package(OpenCASCADE CONFIG REQUIRED)

set(OCC_LIBS TKernel TKMath TKG2d TKG3d TKGeomBase TKBRep TKGeomAlgo TKTopAlgo TKPrim
             TKBO TKShHealing TKMesh TKService TKV3d TKOpenGl TKDESTEP TKDESTL TKXSBase TKLCAF)

add_library(opencad_core STATIC
    src/core/Document.cpp
    src/core/Geometry.cpp
    src/core/CommandParser.cpp
    src/io/StepIO.cpp)
target_include_directories(opencad_core PUBLIC src ${OpenCASCADE_INCLUDE_DIR})
target_link_libraries(opencad_core PUBLIC ${OCC_LIBS})

add_executable(opencad
    src/main.cpp
    src/ui/MainWindow.cpp
    src/ui/Viewer.cpp
    src/ui/CommandLine.cpp)
target_link_libraries(opencad PRIVATE opencad_core Qt6::Widgets Qt6::OpenGLWidgets)

enable_testing()
find_package(GTest CONFIG REQUIRED)
add_executable(opencad_tests tests/test_core.cpp)
target_link_libraries(opencad_tests PRIVATE opencad_core GTest::gtest_main)
add_test(NAME core COMMAND opencad_tests)

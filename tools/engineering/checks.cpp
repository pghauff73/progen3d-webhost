// Single-use WASI reactor. The caller bounds input and discards the worker after each scene.
#include "EnergyCatalog.h"
#include "SolidIntegrity.h"
#include <cstring>

namespace {
const auto catalog = epg::default_catalog();
std::vector<epg::Object> objects;
std::vector<epg::Link> links;
std::vector<sic::Mesh> meshes;
std::vector<float> positions;
std::string result;
const std::map<std::string, std::string> domains = {
    {"electrical","ElectricalPort"}, {"control","ControlPort"}, {"gas","PipePort"},
    {"hydraulic","PipePort"}, {"chemical","PipePort"}, {"shaft","Shaft"},
    {"thermal","ThermalInterface"}, {"radiant","ThermalInterface"}, {"microwave","ThermalInterface"}
};
}

#define EXPOSE(name) extern "C" __attribute__((export_name(#name)))
EXPOSE(storage) void* storage(int length) { return std::malloc(length); }
EXPOSE(component) int component(const char* id, const char* kind) {
    if (!catalog.count(kind)) return 0;
    objects.push_back({id,kind,{}});
    return 1;
}
EXPOSE(port) void port(const char* name, const char* type) {
    auto& object = objects.back();
    const auto& ports = catalog.at(object.cls).ports;
    auto found = ports.find(name);
    if (found == ports.end()) return;
    auto domain = domains.find(found->second.domain);
    if (domain != domains.end() && domain->second == type) object.ports.insert(name);
}
EXPOSE(connectPorts) void connectPorts(const char* id, const char* from, const char* out,
                                       const char* to, const char* in) {
    links.push_back({id,{from,out},{to,in}});
}
EXPOSE(vertices) float* vertices(int count) {
    positions.resize(count*3);
    return positions.data();
}
EXPOSE(addMesh) void addMesh(int index, int assigned) {
    sic::Mesh mesh;
    mesh.id = std::to_string(index);
    mesh.assigned = assigned;
    for (int i=0; i<int(positions.size()); i+=3) {
        mesh.vertices.push_back({positions[i], positions[i+1], positions[i+2]});
        if (i%9 == 6) mesh.faces.push_back({i/3-2,i/3-1,i/3});
    }
    meshes.push_back(std::move(mesh));
}
EXPOSE(inspectScene) const char* inspectScene() {
    const auto graph = epg::check(catalog,objects,links);
    const auto report = sic::validate(meshes);
    result = "summary\t"+std::to_string(objects.size())+"\t"+std::to_string(report.valid_meshes)+"\n";
    for (const auto& warning : graph.warnings)
        result += warning.code+"\t"+warning.object+"\twarning\t"+warning.message+"\n";
    for (const auto& issue : report.diagnostics)
        result += issue.code+"\t"+issue.id+(issue.error?"\terror\t":"\twarning\t")+issue.message+"\n";
    for (const auto& contact : report.contacts)
        if (contact.qualifies) result += "contact\t"+contact.a+"\t"+contact.b+"\t"+std::to_string(contact.ratio)+"\n";
    return result.c_str();
}

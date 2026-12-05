// First-run workspace: a collection against public, CORS-friendly test APIs, so Send works straight away.
import { paramsFromUrl, syncPathVars } from "./prepare";
import { kv, newAuth, newCollection, newRequest, uid, type Collection, type Env, type Node, type Request } from "./types";

function r(over: Partial<Request>): Node {
  const req = newRequest(over);
  req.params = paramsFromUrl(req.url, over.params ?? []);
  req.pathVars = syncPathVars(req.url, over.pathVars ?? []);
  return { kind: "request", ...req };
}

export function sampleCollection(): Collection {
  const posts = r({
    name: "List posts",
    url: "{{jsonApi}}/posts?_limit=5",
    headers: [kv("Accept", "application/json")],
    test: `pm.test("Status is 200", () => {\n  pm.response.to.have.status(200);\n});\n\npm.test("Returns five posts", () => {\n  const posts = pm.response.json();\n  pm.expect(posts).to.be.an("array").with.lengthOf(5);\n  pm.expect(posts[0]).to.have.property("title");\n});\n\n// Save the first id for the next request\npm.collectionVariables.set("postId", pm.response.json()[0].id);`,
  });
  const one = r({
    name: "Get one post",
    url: "{{jsonApi}}/posts/:id",
    pathVars: [kv("id", "{{postId}}", true, { desc: "Set by the List posts test script" })],
    test: `pm.test("Has the right id", () => {\n  pm.expect(pm.response.json().id).to.eql(Number(pm.variables.get("postId")));\n});\npm.test("Fast enough", () => {\n  pm.expect(pm.response.responseTime).to.be.below(2000);\n});`,
  });
  const create = r({
    name: "Create a post",
    method: "POST",
    url: "{{jsonApi}}/posts",
    body: { ...newRequest().body, mode: "json", json: `{\n  "title": "Hello from {{$randomFirstName}}",\n  "body": "Sent at {{$isoTimestamp}}",\n  "userId": 1\n}` },
    test: `pm.test("Created", () => {\n  pm.response.to.have.status(201);\n  pm.expect(pm.response.json()).to.include({ userId: 1 });\n});`,
  });
  const update = r({ name: "Update a post", method: "PATCH", url: "{{jsonApi}}/posts/1", body: { ...newRequest().body, mode: "json", json: `{\n  "title": "Updated title"\n}` } });
  const del = r({ name: "Delete a post", method: "DELETE", url: "{{jsonApi}}/posts/1" });

  const query = r({ name: "Query parameters", url: "{{httpbin}}/get?search=api client&page=2", params: [kv("search", "api client"), kv("page", "2"), kv("debug", "true", false, { desc: "Disabled rows are not sent" })] });
  const pre = r({
    name: "Pre-request script",
    method: "POST",
    url: "{{httpbin}}/anything",
    headers: [kv("X-Request-Time", "{{requestTime}}")],
    body: { ...newRequest().body, mode: "json", json: `{\n  "requestTime": "{{requestTime}}"\n}` },
    pre: `// Runs before the request is sent\npm.variables.set("requestTime", new Date().toISOString());\npm.request.headers.add({ key: "X-Added-By-Script", value: "yes" });\nconsole.log("Sending", pm.request.method, pm.request.url.toString());`,
    test: `const echo = pm.response.json();\npm.test("Script header arrived", () => {\n  pm.expect(echo.headers).to.have.property("X-Added-By-Script", "yes");\n});`,
  });
  const form = r({
    name: "Form data",
    method: "POST",
    url: "{{httpbin}}/post",
    body: { ...newRequest().body, mode: "formdata", formdata: [kv("name", "Ada", true, { type: "text" }), kv("role", "engineer", true, { type: "text" }), kv("avatar", "", true, { type: "file", file: null, fileName: "" })] },
  });
  const urlenc = r({ name: "URL-encoded form", method: "POST", url: "{{httpbin}}/post", body: { ...newRequest().body, mode: "urlencoded", urlencoded: [kv("grant", "demo"), kv("message", "hello world & more")] } });
  const basic = r({ name: "Basic auth", url: "{{httpbin}}/basic-auth/{{user}}/{{password}}", auth: { ...newAuth("basic"), user: "{{user}}", pass: "{{password}}" }, test: `pm.test("Authenticated", () => pm.response.to.have.status(200));` });
  const bearer = r({ name: "Bearer token", url: "{{httpbin}}/bearer", auth: { ...newAuth("bearer"), bearer: "{{token}}" } });
  const html = r({ name: "HTML preview", url: "{{httpbin}}/html" });
  const image = r({ name: "Image preview", url: "{{httpbin}}/image/png" });
  const xml = r({ name: "XML response", url: "{{httpbin}}/xml" });
  const delay = r({ name: "Slow response (3 s)", url: "{{httpbin}}/delay/3" });
  const teapot = r({ name: "Status 418", url: "{{httpbin}}/status/418" });
  const gql = r({
    name: "GraphQL countries",
    method: "POST",
    url: "https://countries.trevorblades.com/graphql",
    body: { ...newRequest().body, mode: "graphql", gqlQuery: `query Country($code: ID!) {\n  country(code: $code) {\n    name\n    capital\n    currency\n    emoji\n  }\n}`, gqlVars: `{\n  "code": "PK"\n}` },
  });

  const folder = (name: string, items: Node[]): Node => ({ kind: "folder", id: uid(), name, items, auth: newAuth("inherit"), pre: "", test: "", desc: "", open: false });
  const col = newCollection("Sample APIs", [
    folder("JSONPlaceholder", [posts, one, create, update, del]),
    folder("httpbin", [query, pre, form, urlenc, basic, bearer, html, image, xml, delay, teapot]),
    gql,
  ]);
  (col.items[0] as Node & { kind: "folder" }).open = true;
  col.vars = [kv("jsonApi", "https://jsonplaceholder.typicode.com"), kv("httpbin", "https://httpbin.org"), kv("postId", "1")];
  col.desc = "Public test APIs that allow requests from the browser.";
  return col;
}

export function sampleEnv(): Env {
  return { id: uid(), name: "Demo", vars: [kv("user", "demo"), kv("password", "s3cret", true, { secret: true }), kv("token", "demo-token-123", true, { secret: true })] };
}

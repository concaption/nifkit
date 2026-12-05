// Example Postman collection for the postman-to-openapi tool.
export const POSTMAN_SAMPLE = JSON.stringify(
  {
    info: { name: "Bookstore API", description: "Sample collection", schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json" },
    auth: { type: "bearer", bearer: [{ key: "token", value: "{{token}}", type: "string" }] },
    variable: [{ key: "baseUrl", value: "https://api.example.com/v1" }],
    item: [
      {
        name: "Books",
        item: [
          {
            name: "List books",
            request: {
              method: "GET",
              url: { raw: "{{baseUrl}}/books?limit=20&genre=fiction", host: ["{{baseUrl}}"], path: ["books"], query: [{ key: "limit", value: "20" }, { key: "genre", value: "fiction", description: "Filter by genre" }] },
            },
            response: [
              {
                name: "OK",
                code: 200,
                status: "OK",
                header: [{ key: "Content-Type", value: "application/json" }],
                body: '[{"id":"9b2f6c1e-1a2b-4c3d-8e9f-0a1b2c3d4e5f","title":"Dune","price":9.99,"published":"1965-08-01"}]',
              },
            ],
          },
          {
            name: "Get book",
            request: { method: "GET", url: { raw: "{{baseUrl}}/books/:bookId", host: ["{{baseUrl}}"], path: ["books", ":bookId"], variable: [{ key: "bookId", value: "42", description: "Book ID" }] } },
          },
          {
            name: "Create book",
            request: {
              method: "POST",
              header: [{ key: "Content-Type", value: "application/json" }, { key: "X-Request-Id", value: "abc-123" }],
              body: { mode: "raw", raw: '{\n  "title": "Dune",\n  "author": "Frank Herbert",\n  "price": 9.99,\n  "tags": ["sci-fi"]\n}', options: { raw: { language: "json" } } },
              url: { raw: "{{baseUrl}}/books", host: ["{{baseUrl}}"], path: ["books"] },
            },
            response: [{ name: "Created", code: 201, status: "Created", header: [{ key: "Content-Type", value: "application/json" }], body: '{"id":"9b2f6c1e-1a2b-4c3d-8e9f-0a1b2c3d4e5f","title":"Dune"}' }],
          },
        ],
      },
      {
        name: "Auth",
        item: [
          {
            name: "Log in",
            request: {
              auth: { type: "noauth" },
              method: "POST",
              body: { mode: "urlencoded", urlencoded: [{ key: "email", value: "ada@example.com" }, { key: "password", value: "secret" }] },
              url: "{{baseUrl}}/auth/login",
            },
          },
        ],
      },
    ],
  },
  null,
  2,
);

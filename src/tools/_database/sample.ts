// Small sample database used by the SQLite playground.
export const SAMPLE_DB = `
CREATE TABLE departments (id INTEGER PRIMARY KEY, name TEXT NOT NULL, city TEXT);
CREATE TABLE employees (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  department_id INTEGER REFERENCES departments(id),
  title TEXT,
  salary INTEGER,
  hired_on TEXT
);
CREATE TABLE products (id INTEGER PRIMARY KEY, name TEXT NOT NULL, category TEXT, price REAL);
CREATE TABLE orders (
  id INTEGER PRIMARY KEY,
  product_id INTEGER REFERENCES products(id),
  employee_id INTEGER REFERENCES employees(id),
  quantity INTEGER,
  ordered_at TEXT
);
INSERT INTO departments VALUES (1,'Engineering','Berlin'),(2,'Sales','London'),(3,'Support','Lisbon'),(4,'Finance','London');
INSERT INTO employees VALUES
 (1,'Ada Park',1,'Staff Engineer',128000,'2019-03-11'),
 (2,'Ben Ortiz',1,'Engineer',96000,'2021-07-01'),
 (3,'Chloe Ng',2,'Account Executive',78000,'2020-01-20'),
 (4,'Dev Mehta',2,'Sales Lead',91000,'2018-10-05'),
 (5,'Eva Rossi',3,'Support Specialist',52000,'2022-02-14'),
 (6,'Femi Ade',3,'Support Lead',64000,'2019-11-30'),
 (7,'Gus Lind',4,'Controller',105000,'2017-06-12'),
 (8,'Hana Sato',1,'Engineer',99000,'2023-04-03'),
 (9,'Ivan Petrov',2,'Account Executive',74000,'2023-09-18'),
 (10,'Jo Kim',NULL,'Contractor',60000,'2024-01-08');
INSERT INTO products VALUES
 (1,'Keyboard','Hardware',79.0),(2,'Monitor','Hardware',249.0),(3,'Mouse','Hardware',29.5),
 (4,'IDE License','Software',149.0),(5,'Cloud Credits','Software',500.0),(6,'Headset','Hardware',89.0);
INSERT INTO orders VALUES
 (1,1,2,2,'2024-01-15'),(2,2,2,1,'2024-01-15'),(3,4,1,1,'2024-02-02'),(4,5,8,3,'2024-02-20'),
 (5,3,5,4,'2024-03-01'),(6,6,6,2,'2024-03-07'),(7,2,3,1,'2024-03-19'),(8,1,9,1,'2024-04-11'),
 (9,5,1,2,'2024-04-30'),(10,4,8,1,'2024-05-06'),(11,6,5,1,'2024-05-21'),(12,2,7,2,'2024-06-03');
`;

export const SAMPLE_QUERY = `-- Average salary per department
SELECT d.name AS department,
       COUNT(e.id) AS people,
       ROUND(AVG(e.salary)) AS avg_salary
FROM departments d
LEFT JOIN employees e ON e.department_id = d.id
GROUP BY d.id
ORDER BY avg_salary DESC;

-- Revenue per product
SELECT p.name, SUM(o.quantity * p.price) AS revenue
FROM orders o JOIN products p ON p.id = o.product_id
GROUP BY p.id ORDER BY revenue DESC;`;

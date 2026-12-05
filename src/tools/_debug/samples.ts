// Sample inputs for the debug tools (made up for these tools).

export const JAVA_TRACE = `Exception in thread "main" org.springframework.web.client.HttpServerErrorException: 500 Internal Server Error
\tat org.springframework.web.client.DefaultResponseErrorHandler.handleError(DefaultResponseErrorHandler.java:89)
\tat org.springframework.web.client.RestTemplate.handleResponse(RestTemplate.java:777)
\tat org.springframework.web.client.RestTemplate.doExecute(RestTemplate.java:735)
\tat com.acme.billing.InvoiceClient.fetch(InvoiceClient.java:42)
\tat com.acme.billing.InvoiceService.load(InvoiceService.java:118)
\tat com.acme.billing.InvoiceController.get(InvoiceController.java:31)
\tat java.base/jdk.internal.reflect.DirectMethodHandleAccessor.invoke(DirectMethodHandleAccessor.java:103)
\tat java.base/java.lang.reflect.Method.invoke(Method.java:580)
\tat org.springframework.web.method.support.InvocableHandlerMethod.doInvoke(InvocableHandlerMethod.java:255)
\tat org.springframework.web.servlet.FrameworkServlet.service(FrameworkServlet.java:885)
\tat org.apache.catalina.core.ApplicationFilterChain.doFilter(ApplicationFilterChain.java:166)
Caused by: java.sql.SQLTransientConnectionException: HikariPool-1 - Connection is not available, request timed out after 30000ms.
\tat com.zaxxer.hikari.pool.HikariPool.createTimeoutException(HikariPool.java:696)
\tat com.zaxxer.hikari.pool.HikariPool.getConnection(HikariPool.java:181)
\tat com.acme.billing.InvoiceRepository.findById(InvoiceRepository.java:57)
\tat com.acme.billing.InvoiceService.load(InvoiceService.java:112)
\t... 8 more
Caused by: java.net.SocketTimeoutException: Connect timed out
\tat java.base/sun.nio.ch.NioSocketImpl.timedFinishConnect(NioSocketImpl.java:551)
\tat java.base/java.net.Socket.connect(Socket.java:751)
\tat org.postgresql.core.PGStream.createSocket(PGStream.java:243)
\t... 14 more`;

export const PY_TRACE = `Traceback (most recent call last):
  File "/app/.venv/lib/python3.12/site-packages/requests/adapters.py", line 667, in send
    resp = conn.urlopen(
  File "/app/services/payments.py", line 48, in charge
    response = session.post(url, json=payload, timeout=5)
requests.exceptions.ConnectionError: HTTPSConnectionPool(host='api.stripe.example', port=443): Max retries exceeded

The above exception was the direct cause of the following exception:

Traceback (most recent call last):
  File "/app/main.py", line 22, in <module>
    run()
  File "/app/main.py", line 17, in run
    order.checkout()
  File "/app/models/order.py", line 91, in checkout
    self.total = charge(self.customer, self.amount)
  File "/app/services/payments.py", line 52, in charge
    raise PaymentError(f"charge failed for {customer.id}") from exc
services.payments.PaymentError: charge failed for cus_4821`;

export const NODE_TRACE = `TypeError: Cannot read properties of undefined (reading 'email')
    at sendWelcome (/srv/app/src/mailer.js:27:31)
    at /srv/app/src/routes/users.js:54:11
    at Layer.handle [as handle_request] (/srv/app/node_modules/express/lib/router/layer.js:95:5)
    at next (/srv/app/node_modules/express/lib/router/route.js:149:13)
    at Route.dispatch (/srv/app/node_modules/express/lib/router/route.js:119:3)
    at Layer.handle [as handle_request] (/srv/app/node_modules/express/lib/router/layer.js:95:5)
    at /srv/app/node_modules/express/lib/router/index.js:284:15
    at process.processTicksAndRejections (node:internal/process/task_queues:95:5)
    at async createUser (/srv/app/src/services/users.js:18:3) {
  [cause]: Error: user lookup returned no rows
      at findUser (/srv/app/src/db/users.js:12:11)
      at async createUser (/srv/app/src/services/users.js:15:16)
}`;

export const DOTNET_TRACE = `System.InvalidOperationException: Failed to load order 4821. ---> System.NullReferenceException: Object reference not set to an instance of an object.
   at Acme.Orders.PriceCalculator.Apply(Order order, Discount discount) in C:\\src\\Acme.Orders\\PriceCalculator.cs:line 37
   at Acme.Orders.OrderService.LoadAsync(Int32 id) in C:\\src\\Acme.Orders\\OrderService.cs:line 64
   --- End of inner exception stack trace ---
   at Acme.Orders.OrderService.LoadAsync(Int32 id) in C:\\src\\Acme.Orders\\OrderService.cs:line 71
   at Acme.Api.Controllers.OrdersController.Get(Int32 id) in C:\\src\\Acme.Api\\Controllers\\OrdersController.cs:line 28
   at lambda_method5(Closure, Object)
   at Microsoft.AspNetCore.Mvc.Infrastructure.ActionMethodExecutor.TaskOfIActionResultExecutor.Execute(ActionContext actionContext, IActionResultTypeMapper mapper, ObjectMethodExecutor executor, Object controller, Object[] arguments)
   at Microsoft.AspNetCore.Mvc.Infrastructure.ControllerActionInvoker.<InvokeActionMethodAsync>g__Awaited|12_0(ControllerActionInvoker invoker, ValueTask\`1 actionResultValueTask)
   at Microsoft.AspNetCore.Routing.EndpointMiddleware.<Invoke>g__AwaitRequestTask|7_0(Endpoint endpoint, Task requestTask, ILogger logger)`;

export const GO_TRACE = `panic: runtime error: invalid memory address or nil pointer dereference
[signal SIGSEGV: segmentation violation code=0x1 addr=0x18 pc=0x6b2f1a]

goroutine 42 [running]:
github.com/acme/shop/internal/cart.(*Service).Total(0x0, {0xc0001a2000, 0x3, 0x4})
\t/home/dev/shop/internal/cart/service.go:58 +0x3a
github.com/acme/shop/internal/http.(*Handler).checkout(0xc000110000, {0x8c1a60, 0xc0002a40e0}, 0xc000296000)
\t/home/dev/shop/internal/http/checkout.go:31 +0x105
net/http.HandlerFunc.ServeHTTP(0xc000180010, {0x8c1a60, 0xc0002a40e0}, 0xc000296000)
\t/usr/local/go/src/net/http/server.go:2171 +0x29
net/http.serverHandler.ServeHTTP({0xc0001b2000}, {0x8c1a60, 0xc0002a40e0}, 0xc000296000)
\t/usr/local/go/src/net/http/server.go:3142 +0x8e
created by net/http.(*Server).Serve in goroutine 1
\t/usr/local/go/src/net/http/server.go:3343 +0x48c
exit status 2`;

export const THREAD_DUMP = `2026-12-05 10:14:22
Full thread dump OpenJDK 64-Bit Server VM (21.0.2+13-LTS mixed mode, sharing):

"main" #1 [8101] prio=5 os_prio=0 cpu=812.40ms elapsed=3600.12s tid=0x00007f1c2802b000 nid=8101 waiting on condition  [0x00007f1c2fd7e000]
   java.lang.Thread.State: TIMED_WAITING (sleeping)
\tat java.lang.Thread.sleep0(java.base@21.0.2/Native Method)
\tat java.lang.Thread.sleep(java.base@21.0.2/Thread.java:509)
\tat com.acme.App.main(App.java:40)

"order-worker-1" #31 [8140] prio=5 os_prio=0 cpu=120.30ms elapsed=3590.01s tid=0x00007f1c29a1d800 nid=8140 waiting for monitor entry  [0x00007f1bf41fe000]
   java.lang.Thread.State: BLOCKED (on object monitor)
\tat com.acme.orders.Ledger.post(Ledger.java:88)
\t- waiting to lock <0x000000071a2b3c48> (a com.acme.orders.Account)
\t- locked <0x000000071a2b3d10> (a com.acme.orders.Account)
\tat com.acme.orders.TransferJob.run(TransferJob.java:41)
\tat java.lang.Thread.runWith(java.base@21.0.2/Thread.java:1596)
\tat java.lang.Thread.run(java.base@21.0.2/Thread.java:1583)

"order-worker-2" #32 [8141] prio=5 os_prio=0 cpu=118.77ms elapsed=3590.01s tid=0x00007f1c29a1f000 nid=8141 waiting for monitor entry  [0x00007f1bf40fd000]
   java.lang.Thread.State: BLOCKED (on object monitor)
\tat com.acme.orders.Ledger.post(Ledger.java:88)
\t- waiting to lock <0x000000071a2b3d10> (a com.acme.orders.Account)
\t- locked <0x000000071a2b3c48> (a com.acme.orders.Account)
\tat com.acme.orders.TransferJob.run(TransferJob.java:41)
\tat java.lang.Thread.runWith(java.base@21.0.2/Thread.java:1596)
\tat java.lang.Thread.run(java.base@21.0.2/Thread.java:1583)

"http-nio-8080-exec-1" #40 daemon prio=5 os_prio=0 cpu=40.11ms elapsed=3580.50s tid=0x00007f1c29b00000 nid=8150 waiting on condition  [0x00007f1bf3ffc000]
   java.lang.Thread.State: WAITING (parking)
\tat jdk.internal.misc.Unsafe.park(java.base@21.0.2/Native Method)
\t- parking to wait for  <0x00000007105a1e88> (a java.util.concurrent.locks.AbstractQueuedSynchronizer$ConditionObject)
\tat java.util.concurrent.locks.LockSupport.park(java.base@21.0.2/LockSupport.java:371)
\tat java.util.concurrent.LinkedBlockingQueue.take(java.base@21.0.2/LinkedBlockingQueue.java:435)
\tat org.apache.tomcat.util.threads.TaskQueue.take(TaskQueue.java:141)
\tat java.lang.Thread.run(java.base@21.0.2/Thread.java:1583)

"http-nio-8080-exec-2" #41 daemon prio=5 os_prio=0 cpu=38.02ms elapsed=3580.50s tid=0x00007f1c29b02000 nid=8151 waiting on condition  [0x00007f1bf3efb000]
   java.lang.Thread.State: WAITING (parking)
\tat jdk.internal.misc.Unsafe.park(java.base@21.0.2/Native Method)
\t- parking to wait for  <0x00000007105a1e88> (a java.util.concurrent.locks.AbstractQueuedSynchronizer$ConditionObject)
\tat java.util.concurrent.locks.LockSupport.park(java.base@21.0.2/LockSupport.java:371)
\tat java.util.concurrent.LinkedBlockingQueue.take(java.base@21.0.2/LinkedBlockingQueue.java:435)
\tat org.apache.tomcat.util.threads.TaskQueue.take(TaskQueue.java:141)
\tat java.lang.Thread.run(java.base@21.0.2/Thread.java:1583)

"report-generator" #50 prio=5 os_prio=0 cpu=5021.88ms elapsed=3500.00s tid=0x00007f1c29c00000 nid=8160 runnable  [0x00007f1bf3dfa000]
   java.lang.Thread.State: RUNNABLE
\tat java.util.regex.Pattern$GroupHead.match(java.base@21.0.2/Pattern.java:4810)
\tat com.acme.reports.CsvParser.parseLine(CsvParser.java:77)
\tat com.acme.reports.ReportJob.run(ReportJob.java:52)

"GC Thread#0" os_prio=0 cpu=310.22ms elapsed=3600.10s tid=0x00007f1c28072000 nid=8102 runnable

Found one Java-level deadlock:
=============================
"order-worker-1":
  waiting to lock monitor 0x00007f1bd8003f80 (object 0x000000071a2b3c48, a com.acme.orders.Account),
  which is held by "order-worker-2"
"order-worker-2":
  waiting to lock monitor 0x00007f1bd8006200 (object 0x000000071a2b3d10, a com.acme.orders.Account),
  which is held by "order-worker-1"
`;

export const APP_LOG = `2026-12-05 09:58:01.112 INFO  [main] c.a.App - Starting App v2.4.1 on host web-3 (pid 8101)
2026-12-05 09:58:03.420 INFO  [main] c.a.App - Started App in 2.31 seconds
2026-12-05 10:01:14.006 DEBUG [http-nio-8080-exec-1] c.a.web.RequestLog - GET /api/orders/4821 from 10.0.4.12
2026-12-05 10:01:14.250 WARN  [http-nio-8080-exec-1] c.a.orders.OrderService - Slow query: 231 ms for findById(4821)
2026-12-05 10:02:40.881 ERROR [order-worker-1] c.a.orders.TransferJob - Transfer 9921 failed
java.lang.IllegalStateException: Account 77 is locked
\tat com.acme.orders.Ledger.post(Ledger.java:91)
\tat com.acme.orders.TransferJob.run(TransferJob.java:41)
2026-12-05 10:03:02.004 INFO  [scheduler-1] c.a.reports.ReportJob - Report daily-sales queued
2026-12-05 10:04:12.733 ERROR [http-nio-8080-exec-2] c.a.billing.InvoiceClient - Invoice service unavailable
java.net.SocketTimeoutException: Read timed out
\tat java.base/sun.nio.ch.NioSocketImpl.timedRead(NioSocketImpl.java:278)
\tat com.acme.billing.InvoiceClient.fetch(InvoiceClient.java:42)
2026-12-05 10:05:55.300 WARN  [http-nio-8080-exec-1] c.a.web.RateLimiter - Client 10.0.9.77 exceeded 100 req/min
2026-12-05 10:06:12.420 ERROR [order-worker-2] c.a.orders.TransferJob - Transfer 9925 failed
java.lang.IllegalStateException: Account 12 is locked
\tat com.acme.orders.Ledger.post(Ledger.java:91)
2026-12-05 10:07:30.001 INFO  [scheduler-1] c.a.reports.ReportJob - Report daily-sales finished in 81.2 s
2026-12-05 10:08:44.950 ERROR [http-nio-8080-exec-3] c.a.billing.InvoiceClient - Invoice service unavailable
java.net.SocketTimeoutException: Read timed out
\tat com.acme.billing.InvoiceClient.fetch(InvoiceClient.java:42)
2026-12-05 10:09:01.101 FATAL [main] c.a.App - Out of disk space on /var/lib/app`;

export const ACCESS_LOG = `203.0.113.7 - - [05/Dec/2026:10:00:01 +0000] "GET / HTTP/1.1" 200 5123 "-" "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15" 0.012
203.0.113.7 - - [05/Dec/2026:10:00:02 +0000] "GET /static/app.js HTTP/1.1" 200 88211 "https://shop.example.com/" "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15" 0.004
198.51.100.23 - - [05/Dec/2026:10:00:05 +0000] "GET /api/products?page=2 HTTP/1.1" 200 1432 "-" "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36" 0.231
198.51.100.23 - - [05/Dec/2026:10:00:06 +0000] "POST /api/cart HTTP/1.1" 201 220 "-" "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36" 0.045
192.0.2.55 - - [05/Dec/2026:10:00:09 +0000] "GET /wp-login.php HTTP/1.1" 404 162 "-" "python-requests/2.32.3" 0.001
192.0.2.55 - - [05/Dec/2026:10:00:09 +0000] "GET /.env HTTP/1.1" 404 162 "-" "python-requests/2.32.3" 0.001
66.249.66.1 - - [05/Dec/2026:10:00:12 +0000] "GET /products/blue-mug HTTP/1.1" 200 9821 "-" "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" 0.088
198.51.100.23 - - [05/Dec/2026:10:00:15 +0000] "POST /api/checkout HTTP/1.1" 502 157 "-" "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36" 30.002
203.0.113.7 - - [05/Dec/2026:10:00:18 +0000] "GET /api/products?page=2 HTTP/1.1" 200 1432 "-" "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148" 0.198
203.0.113.9 - - [05/Dec/2026:10:00:21 +0000] "GET /api/orders/4821 HTTP/1.1" 500 98 "-" "okhttp/4.12.0" 1.402
198.51.100.40 - - [05/Dec/2026:10:00:24 +0000] "GET /products/red-mug HTTP/1.1" 304 0 "-" "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0" 0.003
192.0.2.55 - - [05/Dec/2026:10:00:30 +0000] "GET /admin HTTP/1.1" 403 153 "-" "python-requests/2.32.3" 0.001
198.51.100.23 - - [05/Dec/2026:10:00:41 +0000] "POST /api/checkout HTTP/1.1" 200 512 "-" "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36" 2.880`;

export const GC_LOG = `[0.012s][info][gc] Using G1
[0.015s][info][gc,init] Heap Max Capacity: 4G
[1.204s][info][gc,start    ] GC(0) Pause Young (Normal) (G1 Evacuation Pause)
[1.209s][info][gc          ] GC(0) Pause Young (Normal) (G1 Evacuation Pause) 204M->18M(4096M) 5.112ms
[3.880s][info][gc          ] GC(1) Pause Young (Normal) (G1 Evacuation Pause) 220M->41M(4096M) 7.884ms
[6.101s][info][gc          ] GC(2) Pause Young (Normal) (G1 Evacuation Pause) 245M->66M(4096M) 9.020ms
[8.522s][info][gc          ] GC(3) Pause Young (Concurrent Start) (G1 Humongous Allocation) 402M->120M(4096M) 12.441ms
[8.523s][info][gc          ] GC(4) Concurrent Mark Cycle
[8.790s][info][gc          ] GC(4) Pause Remark 180M->175M(4096M) 3.502ms
[8.861s][info][gc          ] GC(4) Pause Cleanup 190M->190M(4096M) 0.412ms
[8.990s][info][gc          ] GC(4) Concurrent Mark Cycle 466.902ms
[11.204s][info][gc          ] GC(5) Pause Young (Prepare Mixed) (G1 Evacuation Pause) 420M->160M(4096M) 14.003ms
[12.400s][info][gc          ] GC(6) Pause Young (Mixed) (G1 Evacuation Pause) 350M->120M(4096M) 18.230ms
[15.008s][info][gc          ] GC(7) Pause Young (Normal) (G1 Evacuation Pause) 900M->320M(4096M) 21.700ms
[18.330s][info][gc          ] GC(8) Pause Young (Normal) (G1 Evacuation Pause) 1500M->710M(4096M) 33.120ms
[22.910s][info][gc          ] GC(9) Pause Young (Normal) (G1 Evacuation Pause) 2400M->1300M(4096M) 48.910ms
[27.002s][info][gc          ] GC(10) Pause Full (G1 Compaction Pause) 3900M->1100M(4096M) 812.004ms
[30.101s][info][gc          ] GC(11) Pause Young (Normal) (G1 Evacuation Pause) 1400M->1150M(4096M) 9.880ms`;

export const HEAP_HISTO = ` num     #instances         #bytes  class name (module)
-------------------------------------------------------
   1:       1824313      186112808  [B (java.base@21.0.2)
   2:       1720105       41282520  java.lang.String (java.base@21.0.2)
   3:        402211       25741504  java.util.HashMap$Node (java.base@21.0.2)
   4:         88212       21003104  [Ljava.util.HashMap$Node; (java.base@21.0.2)
   5:        310004       14880192  com.acme.orders.OrderLine
   6:        120000       11520000  com.acme.orders.Order
   7:        402300        9655200  java.time.LocalDateTime (java.base@21.0.2)
   8:         51003        8160480  [Ljava.lang.Object; (java.base@21.0.2)
   9:        200100        6403200  java.util.ArrayList (java.base@21.0.2)
  10:        180020        5760640  java.math.BigDecimal (java.base@21.0.2)
  11:         60010        3360560  com.acme.cache.CacheEntry
  12:         12001        2496208  java.lang.Class (java.base@21.0.2)
  13:         40000        1920000  java.util.concurrent.ConcurrentHashMap$Node (java.base@21.0.2)
  14:          9011        1153408  [C (java.base@21.0.2)
  15:         30002         960064  java.lang.Integer (java.base@21.0.2)
Total       5449295      340410704`;

export const COLLAPSED_STACKS = `main;App.run;OrderService.load;OrderRepository.findById;JdbcTemplate.query;PgConnection.execute 420
main;App.run;OrderService.load;OrderRepository.findById;JdbcTemplate.query;ResultSetMapper.map 95
main;App.run;OrderService.load;PriceCalculator.apply;BigDecimal.multiply 160
main;App.run;OrderService.load;PriceCalculator.apply;TaxTable.lookup;HashMap.get 40
main;App.run;ReportJob.run;CsvParser.parseLine;Pattern.matcher;Matcher.find 610
main;App.run;ReportJob.run;CsvParser.parseLine;String.split 180
main;App.run;ReportJob.run;ReportWriter.write;BufferedWriter.write 70
main;App.run;HttpServer.handle;JsonEncoder.encode;StringBuilder.append 130
main;App.run;HttpServer.handle;Router.dispatch;AuthFilter.check;Jwt.verify;Signature.verify 210
gc;G1YoungGC;G1EvacuateRegions 140`;

export const CONSOLE_LOG = `12:01:04.112 Navigated to https://shop.example.com/cart
12:01:04.380 app.js:12 [HMR] Waiting for update signal from WDS...
12:01:04.881 VM1123:1 Download the React DevTools for a better development experience: https://reactjs.org/link/react-devtools
12:01:05.002 cart.js:88 Cart loaded {items: 3, total: 54.97}
12:01:05.010 analytics.js:5 Analytics event sent
12:01:05.011 analytics.js:5 Analytics event sent
12:01:05.012 analytics.js:5 Analytics event sent
12:01:05.013 analytics.js:5 Analytics event sent
12:01:06.440 cart.js:140 Uncaught TypeError: Cannot read properties of null (reading 'price')
    at applyCoupon (cart.js:140:22)
    at HTMLButtonElement.<anonymous> (cart.js:201:5)
12:01:06.501 GET https://api.example.com/coupons/SAVE10 404 (Not Found)
12:01:07.020 VM1187:3 [Violation] 'click' handler took 312ms
12:01:08.300 checkout.js:31 Warning: Each child in a list should have a unique "key" prop.
12:01:08.301 checkout.js:31 Warning: Each child in a list should have a unique "key" prop.`;

export const ANSI_SAMPLE = "\u001b[1m> build\u001b[0m\n\u001b[32m✓\u001b[0m compiled \u001b[1msrc/index.ts\u001b[0m in \u001b[33m412ms\u001b[0m\n\u001b[33mwarning\u001b[0m  unused variable \u001b[36m'tmp'\u001b[0m at \u001b[4msrc/util.ts:14:7\u001b[0m\n\u001b[31;1merror\u001b[0m  \u001b[31mType 'string' is not assignable to type 'number'.\u001b[0m\n  \u001b[90m12 |\u001b[0m const total: number = \u001b[38;5;208m\"42\"\u001b[0m;\n\u001b[42;30m PASS \u001b[0m tests/cart.test.ts \u001b[2m(1.2 s)\u001b[0m\n\u001b[41;97m FAIL \u001b[0m tests/checkout.test.ts\n\u001b[38;2;120;160;255mtruecolor text\u001b[0m and \u001b[7minverse\u001b[0m";

// Redis command reference (Redis 7.x). Fields separated by " ;; ":
// name ;; group ;; syntax ;; time complexity ;; since ;; summary ;; example
const RAW = `
GET ;; string ;; GET key ;; O(1) ;; 1.0.0 ;; Returns the string value of a key, or nil when the key does not exist. ;; GET user:1:name
SET ;; string ;; SET key value [NX | XX] [GET] [EX seconds | PX milliseconds | EXAT unix-time-seconds | PXAT unix-time-milliseconds | KEEPTTL] ;; O(1) ;; 1.0.0 ;; Sets the string value of a key, with optional expiry and only-if-absent or only-if-present conditions. ;; SET session:abc "data" EX 3600 NX
SETNX ;; string ;; SETNX key value ;; O(1) ;; 1.0.0 ;; Sets the value only if the key does not exist. Prefer SET ... NX. ;; SETNX lock:job 1
SETEX ;; string ;; SETEX key seconds value ;; O(1) ;; 2.0.0 ;; Sets the value and an expiry in seconds. Prefer SET ... EX. ;; SETEX otp:42 300 918273
GETEX ;; string ;; GETEX key [EX seconds | PX milliseconds | EXAT unix-time-seconds | PXAT unix-time-milliseconds | PERSIST] ;; O(1) ;; 6.2.0 ;; Returns the value and optionally changes the key's expiry. ;; GETEX session:abc EX 3600
GETDEL ;; string ;; GETDEL key ;; O(1) ;; 6.2.0 ;; Returns the value and deletes the key. ;; GETDEL otp:42
MGET ;; string ;; MGET key [key ...] ;; O(N) ;; 1.0.0 ;; Returns the values of several keys in one call. ;; MGET user:1:name user:2:name
MSET ;; string ;; MSET key value [key value ...] ;; O(N) ;; 1.0.1 ;; Sets several keys at once, atomically. ;; MSET a 1 b 2
MSETNX ;; string ;; MSETNX key value [key value ...] ;; O(N) ;; 1.0.1 ;; Sets several keys only if none of them exist. ;; MSETNX a 1 b 2
INCR ;; string ;; INCR key ;; O(1) ;; 1.0.0 ;; Increments the integer value by one, starting from 0 if the key is missing. ;; INCR page:views
INCRBY ;; string ;; INCRBY key increment ;; O(1) ;; 1.0.0 ;; Increments the integer value by the given amount. ;; INCRBY stock:sku1 -2
INCRBYFLOAT ;; string ;; INCRBYFLOAT key increment ;; O(1) ;; 2.6.0 ;; Increments a floating point value. ;; INCRBYFLOAT balance 10.5
DECR ;; string ;; DECR key ;; O(1) ;; 1.0.0 ;; Decrements the integer value by one. ;; DECR seats:left
DECRBY ;; string ;; DECRBY key decrement ;; O(1) ;; 1.0.0 ;; Decrements the integer value by the given amount. ;; DECRBY seats:left 3
APPEND ;; string ;; APPEND key value ;; O(1) ;; 2.0.0 ;; Appends a string to the value and returns the new length. ;; APPEND log "line\\n"
STRLEN ;; string ;; STRLEN key ;; O(1) ;; 2.2.0 ;; Returns the length of the string value in bytes. ;; STRLEN user:1:name
GETRANGE ;; string ;; GETRANGE key start end ;; O(N) ;; 2.4.0 ;; Returns a substring by byte offsets (negative counts from the end). ;; GETRANGE msg 0 9
SETRANGE ;; string ;; SETRANGE key offset value ;; O(1) ;; 2.2.0 ;; Overwrites part of the string starting at an offset. ;; SETRANGE msg 6 "Redis"
LCS ;; string ;; LCS key1 key2 [LEN] [IDX] [MINMATCHLEN min-match-len] [WITHMATCHLEN] ;; O(N*M) ;; 7.0.0 ;; Finds the longest common subsequence of two string values. ;; LCS a b LEN
DEL ;; generic ;; DEL key [key ...] ;; O(N) ;; 1.0.0 ;; Deletes keys and returns how many were removed. Large values are freed synchronously. ;; DEL cart:1 cart:2
UNLINK ;; generic ;; UNLINK key [key ...] ;; O(1) per key ;; 4.0.0 ;; Deletes keys and frees memory in the background. Better than DEL for big values. ;; UNLINK big:set
EXISTS ;; generic ;; EXISTS key [key ...] ;; O(N) ;; 1.0.0 ;; Returns how many of the given keys exist. ;; EXISTS user:1
EXPIRE ;; generic ;; EXPIRE key seconds [NX | XX | GT | LT] ;; O(1) ;; 1.0.0 ;; Sets a time to live in seconds. ;; EXPIRE session:abc 3600
PEXPIRE ;; generic ;; PEXPIRE key milliseconds [NX | XX | GT | LT] ;; O(1) ;; 2.6.0 ;; Sets a time to live in milliseconds. ;; PEXPIRE lock:job 30000
EXPIREAT ;; generic ;; EXPIREAT key unix-time-seconds [NX | XX | GT | LT] ;; O(1) ;; 1.2.0 ;; Expires the key at a Unix timestamp. ;; EXPIREAT promo 1767225600
EXPIRETIME ;; generic ;; EXPIRETIME key ;; O(1) ;; 7.0.0 ;; Returns the absolute Unix time when the key expires. ;; EXPIRETIME promo
TTL ;; generic ;; TTL key ;; O(1) ;; 1.0.0 ;; Returns the remaining time to live in seconds: -1 means no expiry, -2 means the key does not exist. ;; TTL session:abc
PTTL ;; generic ;; PTTL key ;; O(1) ;; 2.6.0 ;; Returns the remaining time to live in milliseconds. ;; PTTL lock:job
PERSIST ;; generic ;; PERSIST key ;; O(1) ;; 2.2.0 ;; Removes the expiry so the key lives forever. ;; PERSIST session:abc
TYPE ;; generic ;; TYPE key ;; O(1) ;; 1.0.0 ;; Returns the type stored at the key: string, list, set, zset, hash or stream. ;; TYPE user:1
RENAME ;; generic ;; RENAME key newkey ;; O(1) ;; 1.0.0 ;; Renames a key, overwriting the target if it exists. ;; RENAME tmp:report report
RENAMENX ;; generic ;; RENAMENX key newkey ;; O(1) ;; 1.0.0 ;; Renames a key only if the new name does not exist. ;; RENAMENX tmp:report report
COPY ;; generic ;; COPY source destination [DB destination-db] [REPLACE] ;; O(N) ;; 6.2.0 ;; Copies a key's value to another key. ;; COPY template:cart cart:9
KEYS ;; generic ;; KEYS pattern ;; O(N) ;; 1.0.0 ;; Returns every key matching a glob pattern. Blocks the server on large databases: use SCAN in production. ;; KEYS user:*
SCAN ;; generic ;; SCAN cursor [MATCH pattern] [COUNT count] [TYPE type] ;; O(1) per call ;; 2.8.0 ;; Iterates over keys in batches without blocking. Repeat with the returned cursor until it is 0. ;; SCAN 0 MATCH user:* COUNT 100
RANDOMKEY ;; generic ;; RANDOMKEY ;; O(1) ;; 1.0.0 ;; Returns a random key name. ;; RANDOMKEY
DUMP ;; generic ;; DUMP key ;; O(1) to O(N*M) ;; 2.6.0 ;; Serialises a value in Redis's internal format for RESTORE. ;; DUMP user:1
RESTORE ;; generic ;; RESTORE key ttl serialized-value [REPLACE] [ABSTTL] [IDLETIME seconds] [FREQ frequency] ;; O(1) to O(N*M) ;; 2.6.0 ;; Creates a key from a DUMP payload. ;; RESTORE user:1 0 "..."
OBJECT ENCODING ;; generic ;; OBJECT ENCODING key ;; O(1) ;; 2.2.3 ;; Shows the internal encoding, such as listpack, intset, hashtable or skiplist. ;; OBJECT ENCODING myhash
OBJECT IDLETIME ;; generic ;; OBJECT IDLETIME key ;; O(1) ;; 2.2.3 ;; Seconds since the key was last read or written. ;; OBJECT IDLETIME session:abc
TOUCH ;; generic ;; TOUCH key [key ...] ;; O(N) ;; 3.2.1 ;; Updates the last access time of keys. ;; TOUCH session:abc
SORT ;; generic ;; SORT key [BY pattern] [LIMIT offset count] [GET pattern [GET pattern ...]] [ASC | DESC] [ALPHA] [STORE destination] ;; O(N+M*log(M)) ;; 1.0.0 ;; Sorts a list, set or sorted set, optionally by external keys. ;; SORT ids DESC LIMIT 0 10
WAIT ;; generic ;; WAIT numreplicas timeout ;; O(1) ;; 3.0.0 ;; Blocks until earlier writes reach the given number of replicas. ;; WAIT 1 1000
HSET ;; hash ;; HSET key field value [field value ...] ;; O(N) for N fields ;; 2.0.0 ;; Sets one or more fields in a hash; returns how many were new. ;; HSET user:1 name Ada email ada@example.com
HGET ;; hash ;; HGET key field ;; O(1) ;; 2.0.0 ;; Returns the value of one field. ;; HGET user:1 email
HMGET ;; hash ;; HMGET key field [field ...] ;; O(N) ;; 2.0.0 ;; Returns the values of several fields. ;; HMGET user:1 name email
HGETALL ;; hash ;; HGETALL key ;; O(N) ;; 2.0.0 ;; Returns every field and value. Slow on very large hashes: use HSCAN. ;; HGETALL user:1
HDEL ;; hash ;; HDEL key field [field ...] ;; O(N) ;; 2.0.0 ;; Removes fields from a hash. ;; HDEL user:1 temp_token
HEXISTS ;; hash ;; HEXISTS key field ;; O(1) ;; 2.0.0 ;; Returns 1 if the field exists. ;; HEXISTS user:1 email
HINCRBY ;; hash ;; HINCRBY key field increment ;; O(1) ;; 2.0.0 ;; Increments an integer field. ;; HINCRBY stats:today signups 1
HINCRBYFLOAT ;; hash ;; HINCRBYFLOAT key field increment ;; O(1) ;; 2.6.0 ;; Increments a float field. ;; HINCRBYFLOAT cart:1 total 9.99
HKEYS ;; hash ;; HKEYS key ;; O(N) ;; 2.0.0 ;; Returns all field names. ;; HKEYS user:1
HVALS ;; hash ;; HVALS key ;; O(N) ;; 2.0.0 ;; Returns all values. ;; HVALS user:1
HLEN ;; hash ;; HLEN key ;; O(1) ;; 2.0.0 ;; Returns the number of fields. ;; HLEN user:1
HSETNX ;; hash ;; HSETNX key field value ;; O(1) ;; 2.0.0 ;; Sets a field only if it does not exist. ;; HSETNX user:1 created 1717000000
HSCAN ;; hash ;; HSCAN key cursor [MATCH pattern] [COUNT count] [NOVALUES] ;; O(1) per call ;; 2.8.0 ;; Iterates over fields in batches. ;; HSCAN user:1 0 MATCH addr:*
HRANDFIELD ;; hash ;; HRANDFIELD key [count [WITHVALUES]] ;; O(N) ;; 6.2.0 ;; Returns random fields. ;; HRANDFIELD prizes 1
HEXPIRE ;; hash ;; HEXPIRE key seconds [NX | XX | GT | LT] FIELDS numfields field [field ...] ;; O(N) ;; 7.4.0 ;; Sets a time to live on individual hash fields. ;; HEXPIRE user:1 600 FIELDS 1 temp_token
LPUSH ;; list ;; LPUSH key element [element ...] ;; O(N) ;; 1.0.0 ;; Adds elements to the head of a list. ;; LPUSH queue:jobs job1
RPUSH ;; list ;; RPUSH key element [element ...] ;; O(N) ;; 1.0.0 ;; Adds elements to the tail of a list. ;; RPUSH queue:jobs job2
LPOP ;; list ;; LPOP key [count] ;; O(N) ;; 1.0.0 ;; Removes and returns elements from the head. ;; LPOP queue:jobs
RPOP ;; list ;; RPOP key [count] ;; O(N) ;; 1.0.0 ;; Removes and returns elements from the tail. ;; RPOP queue:jobs
BLPOP ;; list ;; BLPOP key [key ...] timeout ;; O(N) ;; 2.0.0 ;; Pops from the head, waiting up to timeout seconds (0 = forever) for an element. ;; BLPOP queue:jobs 5
BRPOP ;; list ;; BRPOP key [key ...] timeout ;; O(N) ;; 2.0.0 ;; Pops from the tail, waiting for an element. ;; BRPOP queue:jobs 0
LMOVE ;; list ;; LMOVE source destination LEFT | RIGHT LEFT | RIGHT ;; O(1) ;; 6.2.0 ;; Moves an element between lists atomically; the base of a reliable queue. ;; LMOVE queue:jobs queue:processing LEFT RIGHT
BLMOVE ;; list ;; BLMOVE source destination LEFT | RIGHT LEFT | RIGHT timeout ;; O(1) ;; 6.2.0 ;; Blocking version of LMOVE. ;; BLMOVE queue:jobs queue:processing LEFT RIGHT 5
LMPOP ;; list ;; LMPOP numkeys key [key ...] LEFT | RIGHT [COUNT count] ;; O(N+M) ;; 7.0.0 ;; Pops from the first non-empty list of several. ;; LMPOP 2 q:high q:low LEFT COUNT 10
LRANGE ;; list ;; LRANGE key start stop ;; O(S+N) ;; 1.0.0 ;; Returns a range of elements; 0 -1 returns the whole list. ;; LRANGE feed:1 0 9
LLEN ;; list ;; LLEN key ;; O(1) ;; 1.0.0 ;; Returns the length of a list. ;; LLEN queue:jobs
LINDEX ;; list ;; LINDEX key index ;; O(N) ;; 1.0.0 ;; Returns the element at an index. ;; LINDEX feed:1 0
LSET ;; list ;; LSET key index element ;; O(N) ;; 1.0.0 ;; Replaces the element at an index. ;; LSET feed:1 0 "updated"
LREM ;; list ;; LREM key count element ;; O(N+M) ;; 1.0.0 ;; Removes matching elements (count > 0 from the head, < 0 from the tail, 0 all). ;; LREM queue:processing 1 job1
LTRIM ;; list ;; LTRIM key start stop ;; O(N) ;; 1.0.0 ;; Keeps only the given range; used to cap a list's length. ;; LTRIM feed:1 0 99
LINSERT ;; list ;; LINSERT key BEFORE | AFTER pivot element ;; O(N) ;; 2.2.0 ;; Inserts an element before or after another. ;; LINSERT list BEFORE b a
LPOS ;; list ;; LPOS key element [RANK rank] [COUNT num-matches] [MAXLEN len] ;; O(N) ;; 6.0.6 ;; Returns the index of matching elements. ;; LPOS list c
SADD ;; set ;; SADD key member [member ...] ;; O(N) ;; 1.0.0 ;; Adds members to a set. ;; SADD tags:post:1 redis db
SREM ;; set ;; SREM key member [member ...] ;; O(N) ;; 1.0.0 ;; Removes members from a set. ;; SREM tags:post:1 db
SMEMBERS ;; set ;; SMEMBERS key ;; O(N) ;; 1.0.0 ;; Returns all members. Use SSCAN for very large sets. ;; SMEMBERS tags:post:1
SISMEMBER ;; set ;; SISMEMBER key member ;; O(1) ;; 1.0.0 ;; Returns 1 if the member is in the set. ;; SISMEMBER online:users 42
SMISMEMBER ;; set ;; SMISMEMBER key member [member ...] ;; O(N) ;; 6.2.0 ;; Checks several members at once. ;; SMISMEMBER online:users 1 2 3
SCARD ;; set ;; SCARD key ;; O(1) ;; 1.0.0 ;; Returns the number of members. ;; SCARD online:users
SINTER ;; set ;; SINTER key [key ...] ;; O(N*M) ;; 1.0.0 ;; Returns members present in every set. ;; SINTER tags:redis tags:tutorial
SUNION ;; set ;; SUNION key [key ...] ;; O(N) ;; 1.0.0 ;; Returns members present in any set. ;; SUNION a b
SDIFF ;; set ;; SDIFF key [key ...] ;; O(N) ;; 1.0.0 ;; Returns members of the first set not in the others. ;; SDIFF all:users banned:users
SINTERSTORE ;; set ;; SINTERSTORE destination key [key ...] ;; O(N*M) ;; 1.0.0 ;; Stores the intersection in a new key. ;; SINTERSTORE common a b
SINTERCARD ;; set ;; SINTERCARD numkeys key [key ...] [LIMIT limit] ;; O(N*M) ;; 7.0.0 ;; Returns only the size of the intersection. ;; SINTERCARD 2 a b
SPOP ;; set ;; SPOP key [count] ;; O(N) ;; 1.0.0 ;; Removes and returns random members. ;; SPOP raffle 1
SRANDMEMBER ;; set ;; SRANDMEMBER key [count] ;; O(N) ;; 1.0.0 ;; Returns random members without removing them. ;; SRANDMEMBER raffle 3
SMOVE ;; set ;; SMOVE source destination member ;; O(1) ;; 1.0.0 ;; Moves a member between sets. ;; SMOVE pending done task:7
SSCAN ;; set ;; SSCAN key cursor [MATCH pattern] [COUNT count] ;; O(1) per call ;; 2.8.0 ;; Iterates over members in batches. ;; SSCAN online:users 0 COUNT 100
ZADD ;; sorted-set ;; ZADD key [NX | XX] [GT | LT] [CH] [INCR] score member [score member ...] ;; O(log(N)) per member ;; 1.2.0 ;; Adds members with scores, or updates their scores. ;; ZADD leaderboard 1500 ada 1200 bob
ZREM ;; sorted-set ;; ZREM key member [member ...] ;; O(M*log(N)) ;; 1.2.0 ;; Removes members. ;; ZREM leaderboard bob
ZSCORE ;; sorted-set ;; ZSCORE key member ;; O(1) ;; 1.2.0 ;; Returns a member's score. ;; ZSCORE leaderboard ada
ZMSCORE ;; sorted-set ;; ZMSCORE key member [member ...] ;; O(N) ;; 6.2.0 ;; Returns several members' scores. ;; ZMSCORE leaderboard ada bob
ZINCRBY ;; sorted-set ;; ZINCRBY key increment member ;; O(log(N)) ;; 1.2.0 ;; Increments a member's score. ;; ZINCRBY leaderboard 50 ada
ZRANGE ;; sorted-set ;; ZRANGE key start stop [BYSCORE | BYLEX] [REV] [LIMIT offset count] [WITHSCORES] ;; O(log(N)+M) ;; 1.2.0 ;; Returns members by rank, score or lexical range. Replaces ZRANGEBYSCORE and ZREVRANGE. ;; ZRANGE leaderboard 0 9 REV WITHSCORES
ZRANGESTORE ;; sorted-set ;; ZRANGESTORE dst src min max [BYSCORE | BYLEX] [REV] [LIMIT offset count] ;; O(log(N)+M) ;; 6.2.0 ;; Stores a range in another key. ;; ZRANGESTORE top10 leaderboard 0 9 REV
ZRANGEBYSCORE ;; sorted-set ;; ZRANGEBYSCORE key min max [WITHSCORES] [LIMIT offset count] ;; O(log(N)+M) ;; 1.0.5 ;; Returns members with scores in a range (use ZRANGE ... BYSCORE in new code). ;; ZRANGEBYSCORE events 1717000000 +inf
ZRANK ;; sorted-set ;; ZRANK key member [WITHSCORE] ;; O(log(N)) ;; 2.0.0 ;; Returns a member's rank, lowest score first. ;; ZRANK leaderboard ada
ZREVRANK ;; sorted-set ;; ZREVRANK key member [WITHSCORE] ;; O(log(N)) ;; 2.0.0 ;; Returns a member's rank, highest score first. ;; ZREVRANK leaderboard ada
ZCARD ;; sorted-set ;; ZCARD key ;; O(1) ;; 1.2.0 ;; Returns the number of members. ;; ZCARD leaderboard
ZCOUNT ;; sorted-set ;; ZCOUNT key min max ;; O(log(N)) ;; 2.0.0 ;; Counts members with scores in a range. ;; ZCOUNT leaderboard 1000 +inf
ZREMRANGEBYSCORE ;; sorted-set ;; ZREMRANGEBYSCORE key min max ;; O(log(N)+M) ;; 1.2.0 ;; Removes members with scores in a range; used to trim time windows. ;; ZREMRANGEBYSCORE ratelimit:ip -inf 1717000000
ZREMRANGEBYRANK ;; sorted-set ;; ZREMRANGEBYRANK key start stop ;; O(log(N)+M) ;; 2.0.0 ;; Removes members by rank. ;; ZREMRANGEBYRANK leaderboard 0 -101
ZPOPMIN ;; sorted-set ;; ZPOPMIN key [count] ;; O(log(N)*M) ;; 5.0.0 ;; Removes and returns the lowest-scored members. ;; ZPOPMIN delayed:jobs
ZPOPMAX ;; sorted-set ;; ZPOPMAX key [count] ;; O(log(N)*M) ;; 5.0.0 ;; Removes and returns the highest-scored members. ;; ZPOPMAX leaderboard
BZPOPMIN ;; sorted-set ;; BZPOPMIN key [key ...] timeout ;; O(log(N)) ;; 5.0.0 ;; Blocking ZPOPMIN. ;; BZPOPMIN delayed:jobs 5
ZUNIONSTORE ;; sorted-set ;; ZUNIONSTORE destination numkeys key [key ...] [WEIGHTS weight [weight ...]] [AGGREGATE SUM | MIN | MAX] ;; O(N)+O(M*log(M)) ;; 2.0.0 ;; Stores the union of sorted sets with combined scores. ;; ZUNIONSTORE weekly 7 d1 d2 d3 d4 d5 d6 d7
ZINTERSTORE ;; sorted-set ;; ZINTERSTORE destination numkeys key [key ...] [WEIGHTS weight [weight ...]] [AGGREGATE SUM | MIN | MAX] ;; O(N*K)+O(M*log(M)) ;; 2.0.0 ;; Stores the intersection of sorted sets. ;; ZINTERSTORE both 2 a b
ZSCAN ;; sorted-set ;; ZSCAN key cursor [MATCH pattern] [COUNT count] ;; O(1) per call ;; 2.8.0 ;; Iterates over members and scores in batches. ;; ZSCAN leaderboard 0
XADD ;; stream ;; XADD key [NOMKSTREAM] [MAXLEN | MINID [= | ~] threshold [LIMIT count]] * | id field value [field value ...] ;; O(1) ;; 5.0.0 ;; Appends an entry to a stream; * lets Redis pick the ID. ;; XADD orders MAXLEN ~ 10000 * id 42 total 19.99
XRANGE ;; stream ;; XRANGE key start end [COUNT count] ;; O(N) ;; 5.0.0 ;; Returns entries in an ID range; - and + mean the first and last. ;; XRANGE orders - + COUNT 10
XREVRANGE ;; stream ;; XREVRANGE key end start [COUNT count] ;; O(N) ;; 5.0.0 ;; Returns entries newest first. ;; XREVRANGE orders + - COUNT 1
XREAD ;; stream ;; XREAD [COUNT count] [BLOCK milliseconds] STREAMS key [key ...] id [id ...] ;; O(N) ;; 5.0.0 ;; Reads new entries from streams, optionally waiting. $ means only new entries. ;; XREAD BLOCK 5000 STREAMS orders $
XGROUP CREATE ;; stream ;; XGROUP CREATE key group id | $ [MKSTREAM] [ENTRIESREAD entries-read] ;; O(1) ;; 5.0.0 ;; Creates a consumer group on a stream. ;; XGROUP CREATE orders workers $ MKSTREAM
XREADGROUP ;; stream ;; XREADGROUP GROUP group consumer [COUNT count] [BLOCK milliseconds] [NOACK] STREAMS key [key ...] id [id ...] ;; O(M) ;; 5.0.0 ;; Reads entries as a consumer in a group; > means entries never delivered to this group. ;; XREADGROUP GROUP workers w1 COUNT 10 BLOCK 2000 STREAMS orders >
XACK ;; stream ;; XACK key group id [id ...] ;; O(1) per ID ;; 5.0.0 ;; Marks entries as processed so they leave the pending list. ;; XACK orders workers 1717000000000-0
XPENDING ;; stream ;; XPENDING key group [[IDLE min-idle-time] start end count [consumer]] ;; O(N) ;; 5.0.0 ;; Lists entries delivered but not yet acknowledged. ;; XPENDING orders workers - + 10
XCLAIM ;; stream ;; XCLAIM key group consumer min-idle-time id [id ...] [IDLE ms] [TIME unix-time-milliseconds] [RETRYCOUNT count] [FORCE] [JUSTID] ;; O(log N) ;; 5.0.0 ;; Takes over pending entries from a stuck consumer. ;; XCLAIM orders workers w2 60000 1717000000000-0
XAUTOCLAIM ;; stream ;; XAUTOCLAIM key group consumer min-idle-time start [COUNT count] [JUSTID] ;; O(1) ;; 6.2.0 ;; Claims idle pending entries in batches. ;; XAUTOCLAIM orders workers w2 60000 0-0 COUNT 25
XLEN ;; stream ;; XLEN key ;; O(1) ;; 5.0.0 ;; Returns the number of entries. ;; XLEN orders
XTRIM ;; stream ;; XTRIM key MAXLEN | MINID [= | ~] threshold [LIMIT count] ;; O(N) ;; 5.0.0 ;; Trims a stream by length or minimum ID. ;; XTRIM orders MAXLEN ~ 1000
XDEL ;; stream ;; XDEL key id [id ...] ;; O(1) per ID ;; 5.0.0 ;; Deletes entries by ID. ;; XDEL orders 1717000000000-0
XINFO STREAM ;; stream ;; XINFO STREAM key [FULL [COUNT count]] ;; O(1) ;; 5.0.0 ;; Shows stream details: length, groups, first and last entries. ;; XINFO STREAM orders
SETBIT ;; bitmap ;; SETBIT key offset value ;; O(1) ;; 2.2.0 ;; Sets or clears one bit. ;; SETBIT active:2024-06-01 42 1
GETBIT ;; bitmap ;; GETBIT key offset ;; O(1) ;; 2.2.0 ;; Returns one bit. ;; GETBIT active:2024-06-01 42
BITCOUNT ;; bitmap ;; BITCOUNT key [start end [BYTE | BIT]] ;; O(N) ;; 2.6.0 ;; Counts bits set to 1. ;; BITCOUNT active:2024-06-01
BITOP ;; bitmap ;; BITOP AND | OR | XOR | NOT destkey key [key ...] ;; O(N) ;; 2.6.0 ;; Combines bitmaps with a bitwise operation. ;; BITOP AND both day1 day2
BITPOS ;; bitmap ;; BITPOS key bit [start [end [BYTE | BIT]]] ;; O(N) ;; 2.8.7 ;; Finds the first bit set to 0 or 1. ;; BITPOS seats 0
BITFIELD ;; bitmap ;; BITFIELD key [GET encoding offset | [OVERFLOW WRAP | SAT | FAIL] SET encoding offset value | INCRBY encoding offset increment ...] ;; O(1) per subcommand ;; 3.2.0 ;; Reads and writes packed integers of any width. ;; BITFIELD counters INCRBY u8 0 1
PFADD ;; hyperloglog ;; PFADD key [element [element ...]] ;; O(1) per element ;; 2.8.9 ;; Adds elements to a HyperLogLog for approximate unique counting (12 KB max). ;; PFADD visitors:today 1.2.3.4
PFCOUNT ;; hyperloglog ;; PFCOUNT key [key ...] ;; O(1) ;; 2.8.9 ;; Returns the approximate unique count (about 0.81% error). ;; PFCOUNT visitors:today
PFMERGE ;; hyperloglog ;; PFMERGE destkey [sourcekey [sourcekey ...]] ;; O(N) ;; 2.8.9 ;; Merges HyperLogLogs. ;; PFMERGE visitors:week d1 d2 d3
GEOADD ;; geo ;; GEOADD key [NX | XX] [CH] longitude latitude member [longitude latitude member ...] ;; O(log(N)) per item ;; 3.2.0 ;; Adds places with coordinates (longitude first). ;; GEOADD shops 13.361389 38.115556 palermo
GEOSEARCH ;; geo ;; GEOSEARCH key FROMMEMBER member | FROMLONLAT longitude latitude BYRADIUS radius M | KM | FT | MI | BYBOX width height M | KM | FT | MI [ASC | DESC] [COUNT count [ANY]] [WITHCOORD] [WITHDIST] [WITHHASH] ;; O(N+log(M)) ;; 6.2.0 ;; Finds places within a radius or box. ;; GEOSEARCH shops FROMLONLAT 15 37 BYRADIUS 200 KM ASC WITHDIST
GEODIST ;; geo ;; GEODIST key member1 member2 [M | KM | FT | MI] ;; O(1) ;; 3.2.0 ;; Returns the distance between two places. ;; GEODIST shops palermo catania km
GEOPOS ;; geo ;; GEOPOS key [member [member ...]] ;; O(1) per member ;; 3.2.0 ;; Returns stored coordinates. ;; GEOPOS shops palermo
PUBLISH ;; pubsub ;; PUBLISH channel message ;; O(N+M) ;; 2.0.0 ;; Sends a message to every subscriber of a channel; returns how many received it. Messages are not stored. ;; PUBLISH news "hello"
SUBSCRIBE ;; pubsub ;; SUBSCRIBE channel [channel ...] ;; O(N) ;; 2.0.0 ;; Listens for messages on channels. The connection can then only run pub/sub commands. ;; SUBSCRIBE news
PSUBSCRIBE ;; pubsub ;; PSUBSCRIBE pattern [pattern ...] ;; O(N) ;; 2.0.0 ;; Subscribes to channels matching glob patterns. ;; PSUBSCRIBE news.*
UNSUBSCRIBE ;; pubsub ;; UNSUBSCRIBE [channel [channel ...]] ;; O(N) ;; 2.0.0 ;; Stops listening to channels. ;; UNSUBSCRIBE news
SPUBLISH ;; pubsub ;; SPUBLISH shardchannel message ;; O(N) ;; 7.0.0 ;; Publishes to a shard channel in Redis Cluster. ;; SPUBLISH orders:eu "new"
PUBSUB CHANNELS ;; pubsub ;; PUBSUB CHANNELS [pattern] ;; O(N) ;; 2.8.0 ;; Lists channels with at least one subscriber. ;; PUBSUB CHANNELS news*
MULTI ;; transactions ;; MULTI ;; O(1) ;; 1.2.0 ;; Starts a transaction; later commands are queued until EXEC. ;; MULTI
EXEC ;; transactions ;; EXEC ;; Depends on queued commands ;; 1.2.0 ;; Runs all queued commands atomically. Returns nil if a WATCHed key changed. ;; EXEC
DISCARD ;; transactions ;; DISCARD ;; O(N) ;; 2.0.0 ;; Drops the queued commands. ;; DISCARD
WATCH ;; transactions ;; WATCH key [key ...] ;; O(1) per key ;; 2.2.0 ;; Makes the next EXEC fail if any watched key changes (optimistic locking). ;; WATCH balance:1
UNWATCH ;; transactions ;; UNWATCH ;; O(1) ;; 2.2.0 ;; Forgets all watched keys. ;; UNWATCH
EVAL ;; scripting ;; EVAL script numkeys [key [key ...]] [arg [arg ...]] ;; Depends on the script ;; 2.6.0 ;; Runs a Lua script atomically on the server. ;; EVAL "return redis.call('GET', KEYS[1])" 1 user:1
EVALSHA ;; scripting ;; EVALSHA sha1 numkeys [key [key ...]] [arg [arg ...]] ;; Depends on the script ;; 2.6.0 ;; Runs a cached script by its SHA1 hash. ;; EVALSHA 6b1bf486... 1 user:1
SCRIPT LOAD ;; scripting ;; SCRIPT LOAD script ;; O(N) ;; 2.6.0 ;; Caches a script and returns its SHA1. ;; SCRIPT LOAD "return 1"
FUNCTION LOAD ;; scripting ;; FUNCTION LOAD [REPLACE] function-code ;; O(1) ;; 7.0.0 ;; Loads a library of named functions that survive restarts and replicate. ;; FUNCTION LOAD "#!lua name=mylib ..."
FCALL ;; scripting ;; FCALL function numkeys [key [key ...]] [arg [arg ...]] ;; Depends on the function ;; 7.0.0 ;; Calls a function loaded with FUNCTION LOAD. ;; FCALL myfunc 1 user:1
PING ;; connection ;; PING [message] ;; O(1) ;; 1.0.0 ;; Checks the connection; replies PONG. ;; PING
AUTH ;; connection ;; AUTH [username] password ;; O(N) ;; 1.0.0 ;; Authenticates the connection. With ACLs (6.0+) pass a user name too. ;; AUTH app s3cret
SELECT ;; connection ;; SELECT index ;; O(1) ;; 1.0.0 ;; Switches to another logical database (0-15 by default). Not available in Cluster. ;; SELECT 1
HELLO ;; connection ;; HELLO [protover [AUTH username password] [SETNAME clientname]] ;; O(1) ;; 6.0.0 ;; Switches protocol (RESP3) and returns server info. ;; HELLO 3
CLIENT LIST ;; connection ;; CLIENT LIST [TYPE NORMAL | MASTER | REPLICA | PUBSUB] [ID client-id ...] ;; O(N) ;; 2.4.0 ;; Lists connected clients with address, idle time and last command. ;; CLIENT LIST TYPE NORMAL
CLIENT SETNAME ;; connection ;; CLIENT SETNAME connection-name ;; O(1) ;; 2.6.9 ;; Names the connection so it shows in CLIENT LIST. ;; CLIENT SETNAME worker-1
CLIENT KILL ;; connection ;; CLIENT KILL [ID client-id] [ADDR ip:port] [USER username] [SKIPME yes | no] ;; O(N) ;; 2.4.0 ;; Closes client connections. ;; CLIENT KILL ADDR 10.0.0.5:51234
QUIT ;; connection ;; QUIT ;; O(1) ;; 1.0.0 ;; Closes the connection (deprecated in 7.2; just close the socket). ;; QUIT
INFO ;; server ;; INFO [section [section ...]] ;; O(1) ;; 1.0.0 ;; Returns server stats: memory, clients, persistence, replication, keyspace and more. ;; INFO memory
DBSIZE ;; server ;; DBSIZE ;; O(1) ;; 1.0.0 ;; Returns the number of keys in the current database. ;; DBSIZE
FLUSHDB ;; server ;; FLUSHDB [ASYNC | SYNC] ;; O(N) ;; 1.0.0 ;; Deletes every key in the current database. ;; FLUSHDB ASYNC
FLUSHALL ;; server ;; FLUSHALL [ASYNC | SYNC] ;; O(N) ;; 1.0.0 ;; Deletes every key in every database. ;; FLUSHALL ASYNC
CONFIG GET ;; server ;; CONFIG GET parameter [parameter ...] ;; O(N) ;; 2.0.0 ;; Reads configuration values; accepts glob patterns. ;; CONFIG GET maxmemory*
CONFIG SET ;; server ;; CONFIG SET parameter value [parameter value ...] ;; O(N) ;; 2.0.0 ;; Changes configuration at run time (not saved unless CONFIG REWRITE). ;; CONFIG SET maxmemory-policy allkeys-lru
CONFIG REWRITE ;; server ;; CONFIG REWRITE ;; O(1) ;; 2.8.0 ;; Writes the running configuration back to redis.conf. ;; CONFIG REWRITE
SAVE ;; server ;; SAVE ;; O(N) ;; 1.0.0 ;; Writes an RDB snapshot synchronously, blocking the server. ;; SAVE
BGSAVE ;; server ;; BGSAVE [SCHEDULE] ;; O(1) ;; 1.0.0 ;; Writes an RDB snapshot in a forked child process. ;; BGSAVE
BGREWRITEAOF ;; server ;; BGREWRITEAOF ;; O(1) ;; 1.0.0 ;; Rewrites the append-only file in the background to shrink it. ;; BGREWRITEAOF
LASTSAVE ;; server ;; LASTSAVE ;; O(1) ;; 1.0.0 ;; Returns the Unix time of the last successful save. ;; LASTSAVE
SLOWLOG GET ;; server ;; SLOWLOG GET [count] ;; O(N) ;; 2.2.12 ;; Shows the slowest recent commands (above slowlog-log-slower-than). ;; SLOWLOG GET 10
MEMORY USAGE ;; server ;; MEMORY USAGE key [SAMPLES count] ;; O(N) ;; 4.0.0 ;; Estimates how many bytes a key and its value use. ;; MEMORY USAGE user:1
MEMORY DOCTOR ;; server ;; MEMORY DOCTOR ;; O(1) ;; 4.0.0 ;; Reports memory problems and advice. ;; MEMORY DOCTOR
LATENCY DOCTOR ;; server ;; LATENCY DOCTOR ;; O(1) ;; 2.8.13 ;; Reports latency spikes and likely causes. ;; LATENCY DOCTOR
MONITOR ;; server ;; MONITOR ;; O(1) ;; 1.0.0 ;; Streams every command the server runs. Heavy: use briefly, never in production for long. ;; MONITOR
TIME ;; server ;; TIME ;; O(1) ;; 2.6.0 ;; Returns the server time as seconds and microseconds. ;; TIME
ROLE ;; server ;; ROLE ;; O(1) ;; 2.8.12 ;; Returns whether the instance is a master, replica or sentinel. ;; ROLE
REPLICAOF ;; server ;; REPLICAOF host port | NO ONE ;; O(1) ;; 5.0.0 ;; Makes the server a replica of another, or promotes it with NO ONE. ;; REPLICAOF 10.0.0.2 6379
SHUTDOWN ;; server ;; SHUTDOWN [NOSAVE | SAVE] [NOW] [FORCE] [ABORT] ;; O(N) ;; 1.0.0 ;; Saves (if configured) and stops the server. ;; SHUTDOWN SAVE
ACL SETUSER ;; server ;; ACL SETUSER username [rule [rule ...]] ;; O(N) ;; 6.0.0 ;; Creates or changes a user with rules for passwords, commands and key patterns. ;; ACL SETUSER app on >s3cret ~app:* +@read +@write
ACL WHOAMI ;; server ;; ACL WHOAMI ;; O(1) ;; 6.0.0 ;; Returns the user name of the current connection. ;; ACL WHOAMI
ACL LIST ;; server ;; ACL LIST ;; O(N) ;; 6.0.0 ;; Lists users and their rules. ;; ACL LIST
CLUSTER INFO ;; cluster ;; CLUSTER INFO ;; O(1) ;; 3.0.0 ;; Shows cluster state, slots assigned and known nodes. ;; CLUSTER INFO
CLUSTER NODES ;; cluster ;; CLUSTER NODES ;; O(N) ;; 3.0.0 ;; Lists nodes with their roles and slot ranges. ;; CLUSTER NODES
CLUSTER KEYSLOT ;; cluster ;; CLUSTER KEYSLOT key ;; O(N) ;; 3.0.0 ;; Returns the hash slot for a key. Use {tags} to keep related keys in one slot. ;; CLUSTER KEYSLOT user:{42}:cart
CLUSTER SHARDS ;; cluster ;; CLUSTER SHARDS ;; O(N) ;; 7.0.0 ;; Returns shards with their slot ranges and nodes. ;; CLUSTER SHARDS
`;

export type RedisCmd = { name: string; group: string; syntax: string; complexity: string; since: string; summary: string; example: string };

export const REDIS_CMDS: RedisCmd[] = RAW.trim()
  .split("\n")
  .map((l) => {
    const [name, group, syntax, complexity, since, summary, example] = l.split(" ;; ");
    return { name, group, syntax, complexity, since, summary, example };
  });

export const REDIS_GROUPS = ["string", "generic", "hash", "list", "set", "sorted-set", "stream", "bitmap", "hyperloglog", "geo", "pubsub", "transactions", "scripting", "connection", "server", "cluster"];

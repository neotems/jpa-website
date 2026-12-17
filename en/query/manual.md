# Query Manual

This page connects the query capabilities scattered across the chapters into one end-to-end path: choose the right API, finish your first paged query, then apply recipes by scenario. Every section gives runnable examples and links to the detailed page.

## Choosing a query approach

| Requirement | Recommended approach | Details |
| --- | --- | --- |
| CRUD and derived queries with fixed conditions | Spring Data JPA `Repository` | [DAO & CRUD](/en/core/dao) |
| Runtime dynamic conditions, all `AND`, no joins | `QueryWrapper` + `JpaPlusDao` | [Dynamic Queries](/en/core/query-wrapper) |
| Dynamic conditions + joins / `OR` groups / distinct count / fetch join paging | `SpecWrapper` + `JpaPlusSpecExecutor` | [Specification Builder](/en/core/specification), [Executor](/en/core/executor) |
| Fixed-structure HQL with `join`, subqueries or aggregation, or batch updates/deletes | `HqlWrapper` / `JpaPlusHqlExecutor` | [HQL Queries](/en/query/hql) |
| Database-specific syntax, complex joins, `union`, hand-tuned SQL | `SqlWrapper` / `JpaPlusSqlExecutor` | [Native SQL](/en/query/sql) |

Decide in order:

1. Repository methods or derived queries can express it → stay with Spring Data JPA.
2. Just combining several plain field conditions with `AND` → `QueryWrapper`.
3. Joins, `OR` groups, distinct counting or fetch join → `SpecWrapper` + executor.
4. HQL semantics (entity joins, aggregation, subqueries) → `HqlWrapper` + executor.
5. Database dialect features, `union`, or already-tuned SQL → `SqlWrapper` + executor.

`SpecWrapper`, `HqlWrapper` and `SqlWrapper` all accept `apply(Object param)` to parse the same `@QueryCondition` query parameter object, so one parameter class works across all three implementations.

## Quick start: an order list page

The complete flow for a paged order query with dynamic conditions.

### 1. Add the dependency

```xml
<dependency>
    <groupId>io.github.neopen</groupId>
    <artifactId>spring-boot-jpa-plus-starter</artifactId>
    <version>${version}</version>
</dependency>
```

`starter` registers the `JpaPlusHqlExecutor` and `JpaPlusSqlExecutor` beans; `JpaPlusSpecExecutor` is created directly from an `EntityManager`.

### 2. Define the query parameters

```java
public class OrderQueryParam {

    @QueryCondition(group = "keyword", operator = ConditionOperator.LIKE)
    private String orderNo;

    @QueryCondition(group = "keyword", operator = ConditionOperator.LIKE)
    private String receiverName;

    @QueryCondition
    private String status;

    @QueryCondition(value = "totalAmount", operator = ConditionOperator.GE)
    private BigDecimal minTotalAmount;

    private String sort;
}
```

- `null`, blank strings and empty collections are skipped automatically, no `if` checks needed in the service.
- The two fields in the `keyword` group are combined with `OR`, everything else with `AND`: `(order_no like ? or receiver_name like ?) and status = ? and total_amount >= ?`.

### 3. Query in the service

```java
@Service
public class OrderQueryService {

    private final JpaPlusSpecExecutor<Order> executor;

    public OrderQueryService(EntityManager entityManager) {
        this.executor = JpaPlusSpecExecutor.of(entityManager, Order.class);
    }

    public Page<Order> page(OrderQueryParam param, Pageable pageable) {
        Specification<Order> spec = SpecWrapper.create(Order.class)
                .apply(param)
                .toSpecification();

        return executor.findPage(spec, pageable);
    }
}
```

The executor automatically appends logical-delete, tenant and data-permission conditions (see "Filter chain" below); the service only expresses business conditions.

### 4. Accept paging and sorting in the controller

```java
@GetMapping("/orders")
public Page<Order> page(
        OrderQueryParam param,
        @RequestParam(defaultValue = "1") int page,
        @RequestParam(defaultValue = "10") int size
) {
    Pageable pageable = PageParams.builder()
            .page(page)
            .size(size)
            .sort(param.getSort())
            .entityType(Order.class)
            .build()
            .toPageable();

    return orderQueryService.page(param, pageable);
}
```

`PageParams` uses 1-based page numbers, caps `size` at 500 by default, and validates sort fields against the entity; unknown fields throw `IllegalArgumentException`.

### 5. Sort, page and return

- Request example: `GET /orders?status=PAID&keyword=Zhang&minTotalAmount=100&sort=createTime,desc&page=1&size=10`
- Returns `Page<Order>`: `getContent()` for rows, `getTotalElements()` for total count, `getTotalPages()` for total pages.
- Wrap responses with `JsonPageConverter` from the extension module if needed, see [Paged Responses](/en/extension/response).

## Query conditions

### Annotation conditions: declare once, reuse everywhere

`@QueryCondition` works with `SpecWrapper`, `HqlWrapper` and `SqlWrapper` through `apply(param)`. `QueryWrapper` does not support annotation conditions; call its condition methods directly.

| Operator | Description |
| --- | --- |
| `EQ` / `NE` | Equal / not equal |
| `GT` / `GE` / `LT` / `LE` | Comparisons |
| `LIKE` / `LIKE_LEFT` / `LIKE_RIGHT` / `NOT_LIKE` | Fuzzy matching |
| `IN` / `NOT_IN` | Collection matching |
| `BETWEEN` | Inclusive range, with `endField` naming the end-value field |
| `IS_NULL` / `IS_NOT_NULL` | Field acts as a boolean switch |

See [Annotation Conditions](/en/core/conditions) for all attributes, grouping and nested parameter objects.

### Builder capability comparison

| Capability | `QueryWrapper` | `SpecWrapper` | `HqlWrapper` | `SqlWrapper` |
| --- | --- | --- | --- | --- |
| Field names | Entity properties | Entity properties / Metamodel | Entity property paths | Database columns (camelCase → snake_case) |
| Joins | Not supported | `join` / `fetch` | Written in the statement | Written in `select` |
| Nested grouping | `AND` only | `and` / `or` / `anyOf` | `and` / `or` / `anyOf` | `and` / `or` / `anyOf` |
| Annotation `apply` | Not supported | Yes | Yes | Yes |
| Aggregation & union | Not supported | Via `raw` | `select` / `groupBy` / `having` | `groupBy` / `having` / `union` |
| Auto logical-delete filter | No | Yes, in executor | No | No |
| Typical use | Simple dynamic lists | Joined, complex paging | Fixed-structure HQL | Dialect SQL, reports, union |

## Sorting and pagination

### Three pagination styles

| Style | Parameters | `count` | Best for |
| --- | --- | --- | --- |
| Offset paging | `PageParams` → `Pageable` (1-based page) | Yes | Admin lists needing total pages and random jumps |
| Executor paging | Pass `Pageable` directly (0-based page) | `Page` counts; `findSlice` does not | Composing conditions inside a service |
| Keyset (cursor) paging | `KeysetPageParams` + `KeysetCursor` | No | Infinite scroll, deep paging, large exports |

```java
// Admin list: 1-based page number
Pageable pageable = PageParams.builder()
        .page(1)
        .size(20)
        .sort("createTime,desc")
        .entityType(Order.class)
        .build()
        .toPageable();

// Keyset paging: no cursor on the first page
KeysetPageParams params = KeysetPageParams.builder()
        .size(20)
        .sort(Sort.by("createTime").descending())
        .build();
KeysetPage<Order> page = executor.keyset(spec, params);
if (page.hasNext()) {
    String cursor = page.getNextCursor().encode();
}
```

See [Safe Sorting](/en/core/sorting) and [Keyset Pagination](/en/core/keyset-pagination).

### Sorting rules

- Expression format: `createTime,desc;id,asc`; fields are validated against the entity, with alias and whitelist support.
- For executor paging, the sort carried by `Pageable` takes precedence over builder `orderBy`.
- Never pass external field names directly to `Sort.by(...)`; use `Sorts.parse(...)` or `PageParams` for validation.

## Recipes

### Joined filtering with deduplicated paging

```java
Specification<Order> spec = SpecWrapper.create(Order.class)
        .join("orderProducts")
        .like("orderProducts.productName", "mechanical")
        .eq("status", "PAID")
        .toSpecification();

Page<Order> page = executor.findPage(spec, PageRequest.of(0, 10));
```

`join` enables `distinct` automatically, and the executor counts with `countDistinct`, so one-to-many rows do not inflate the total. When the association should be loaded in the same query, use three-step fetch join paging:

```java
Page<Order> page = executor.findPage(spec, PageRequest.of(0, 10), List.of("orderProducts"));
```

### Keyword OR search

```java
Specification<Order> spec = SpecWrapper.create(Order.class)
        .eq("status", "PAID")
        .anyOf(w -> w.like("orderNo", keyword).like("receiverName", keyword))
        .toSpecification();
```

Equivalent to `status = ? and (order_no like ? or receiver_name like ?)`. The same semantics can be declared with `@QueryCondition(group = "keyword")`.

### Subqueries and existence checks

```java
HqlWrapper<Order> wrapper = HqlWrapper.create(Order.class)
        .exists("select 1 from OrderItem i where i.order.id = o.id and i.sku = :sku",
                Map.of("sku", "A-1001"));
List<Order> orders = hqlExecutor.queryForList(wrapper);
```

`raw`, `exists`, `notExists` and `having` only accept developer-authored static strings; values are passed through parameter binding.

### Aggregation

```java
// HQL aggregation: provide an explicit count statement when paging
Page<Tuple> page = hqlExecutor.queryForPage(
        "select o.status, count(o) from Order o group by o.status",
        "select count(distinct o.status) from Order o",
        null,
        Tuple.class,
        PageRequest.of(0, 10)
);
```

```java
// Native SQL aggregation: getCountSql wraps grouped results in a subquery
SqlWrapper wrapper = SqlWrapper.create("t_order")
        .select("status", "count(*) as total")
        .groupBy("status")
        .having("count(*) > 10");
Page<Object[]> page = sqlExecutor.queryForPage(wrapper, PageRequest.of(0, 10));
```

### Partial columns (DTO projection)

```java
Page<OrderSummary> page = sqlExecutor.queryForDtoPage(
        "select id, order_no as orderNo, total_amount as totalAmount"
                + " from t_order where status = :status",
        Map.of("status", "PAID"),
        OrderSummary.class,
        PageRequest.of(0, 10)
);
```

HQL's `queryForDtoList` / `queryForDtoPage` work the same way; alias matching ignores case and underscores. See [DTO Projection](/en/core/projection).

### Large exports and batch processing

```java
// Stream inside a transaction; always close the Stream
try (Stream<Order> stream = executor.stream(spec)) {
    stream.forEach(this::export);
}

// Automatic per-batch flush / clear, keeping the persistence context small
executor.forEachBatch(spec, 500, batch -> batch.forEach(this::export));
```

`stream` and `forEachBatch` must be consumed inside a transaction; terminate `forEachBatch` early by throwing from the callback.

### Batch update and delete

```java
int updated = hqlExecutor.executeUpdate(
        "update Order o set o.status = :status where o.id in :ids",
        Map.of("status", "CLOSED", "ids", orderIds)
);
```

`executeUpdate` is transactional and joins an existing transaction. Bulk statements bypass the persistence context; entities already loaded in the same transaction must be manually `clear`ed or `refresh`ed.

## Filter chain

With `JpaPlusSpecExecutor`, the following conditions are combined with `AND` in a fixed order:

```text
(logical delete) AND (tenant) AND (data permission)
```

- Logical delete: disable with `logicDelete(false)`; not appended when the entity has no `@LogicDelete`.
- Tenant: not appended when `TenantProvider` returns `null` or blank.
- Data permission: not appended when no `DataPermissionProvider` is registered or the switch is off.
- Skip temporarily with `@IgnoreTenant` / `@IgnoreDataScope`, or `Tenants.runIgnored(...)` / `DataScopes.runIgnored(...)`.
- **HQL, native SQL and `QueryWrapper` do not append logical-delete, tenant or data-permission conditions**; handle them in the statement yourself.

See [FAQ](/en/faq), [Skipping Filters](/en/core/filter-ignore), [Multi-Tenancy](/en/core/tenant) and [Data Permission](/en/core/data-permission).

## Common pitfalls

| Symptom | Cause and fix |
| --- | --- |
| Wrong total for grouped queries | Auto-derived count does not support `group by`, `select distinct` or multiple roots; pass an explicit count statement |
| Builder sort has no effect | In paged queries the `Pageable` sort takes precedence over builder sort |
| Page number off by one | `PageParams` is 1-based; `PageRequest` / executors are 0-based |
| Fuzzy search matches `%` / `_` | `like` does not escape wildcards; escape user input yourself |
| Bad field name only fails at runtime | String field paths are not validated against the metamodel; prefer Metamodel or centralized constants |
| User input concatenated into statements | `raw` / `exists` / `having` take static strings only; pass values via parameter binding |
| Deleted rows still returned | Only Criteria queries (executor / SpecWrapper) append logical-delete filters automatically |
| State leaks across threads | Builders are mutable and not thread-safe; do not share them across requests |

## Related pages

- [Dynamic Queries](/en/core/query-wrapper)
- [Specification Builder](/en/core/specification) / [Specification Executor](/en/core/executor)
- [Annotation Conditions](/en/core/conditions)
- [Safe Sorting](/en/core/sorting) / [Keyset Pagination](/en/core/keyset-pagination)
- [HQL Queries](/en/query/hql) / [Native SQL](/en/query/sql)
- [DTO Projection](/en/core/projection)

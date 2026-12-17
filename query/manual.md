# 查询手册

这一页把分散在各章的查询能力串成一条完整路径：先选对查询方式，再完成第一个分页查询，然后按场景套用配方。每一节都给出可直接运行的示例，并链接到对应的详解页。

## 选择查询方式

| 需求 | 推荐方式 | 详见 |
| --- | --- | --- |
| 固定条件下的 CRUD、派生查询 | Spring Data JPA `Repository` | [DAO 与 CRUD](/core/dao) |
| 运行时动态条件，全部为 `AND`、无连表 | `QueryWrapper` + `JpaPlusDao` | [动态条件查询](/core/query-wrapper) |
| 动态条件 + 连表 / `OR` 分组 / 去重计数 / fetch join 分页 | `SpecWrapper` + `JpaPlusSpecExecutor` | [Specification 构建器](/core/specification)、[执行器](/core/executor) |
| 结构固定、需要 `join` / 子查询 / 聚合的 HQL，或批量更新删除 | `HqlWrapper` / `JpaPlusHqlExecutor` | [HQL 查询](/query/hql) |
| 数据库特性语法、复杂连表、`union`、手写优化 SQL | `SqlWrapper` / `JpaPlusSqlExecutor` | [原生 SQL 查询](/query/sql) |

按顺序判断即可：

1. Repository 自带方法或派生查询能表达 → 直接用 Spring Data JPA。
2. 只是把若干普通字段条件拼起来，且全部按 `AND` 组合 → `QueryWrapper`。
3. 需要连表、`OR` 分组、去重计数或 fetch join → `SpecWrapper` + 执行器。
4. 查询依赖 HQL 语义（实体 join、聚合、子查询）→ `HqlWrapper` + 执行器。
5. 需要数据库方言、`union` 或已经写好的优化 SQL → `SqlWrapper` + 执行器。

`SpecWrapper`、`HqlWrapper`、`SqlWrapper` 都支持 `apply(Object param)` 解析同一份 `@QueryCondition` 查询参数对象，因此查询参数可以在三种实现之间直接复用。

## 快速上手：后台订单分页列表

下面用一个完整的「按条件分页查询订单」示例走通主流程。

### 1. 引入依赖

```xml
<dependency>
    <groupId>io.github.neopen</groupId>
    <artifactId>spring-boot-jpa-plus-starter</artifactId>
    <version>${version}</version>
</dependency>
```

`starter` 会注册 `JpaPlusHqlExecutor` 与 `JpaPlusSqlExecutor` 两个 Bean；`JpaPlusSpecExecutor` 使用 `EntityManager` 直接创建。

### 2. 定义查询参数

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

- `null`、空白字符串、空集合会被自动跳过，不需要在 Service 里写 `if`。
- 同属 `keyword` 分组的两个字段按 `OR` 组合，其余条件按 `AND` 组合：`(order_no like ? or receiver_name like ?) and status = ? and total_amount >= ?`。

### 3. 在 Service 中查询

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

执行器会自动追加逻辑删除、租户与数据权限条件（见下文「过滤链」），业务只需关心自己的查询条件。

### 4. 在 Controller 中接收分页与排序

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

`PageParams` 的页码从 1 开始，`size` 默认上限 500，排序字段会按实体属性校验，前端传入不存在的字段会直接抛 `IllegalArgumentException`。

### 5. 排序、分页与返回

- 请求示例：`GET /orders?status=PAID&keyword=张&minTotalAmount=100&sort=createTime,desc&page=1&size=10`
- 返回 `Page<Order>`：`getContent()` 当前页数据、`getTotalElements()` 总数、`getTotalPages()` 总页数。
- 如需统一响应结构，可结合扩展模块的 `JsonPageConverter`，见 [统一分页响应](/extension/response)。

## 查询条件

### 注解条件：一份声明，四处复用

`@QueryCondition` 可同时用于 `SpecWrapper`、`HqlWrapper`、`SqlWrapper` 的 `apply(param)`；`QueryWrapper` 不支持注解条件，需要逐个调用条件方法。

| 运算符 | 说明 |
| --- | --- |
| `EQ` / `NE` | 等于 / 不等于 |
| `GT` / `GE` / `LT` / `LE` | 大小比较 |
| `LIKE` / `LIKE_LEFT` / `LIKE_RIGHT` / `NOT_LIKE` | 模糊匹配 |
| `IN` / `NOT_IN` | 集合匹配 |
| `BETWEEN` | 闭区间，配合 `endField` 指定结束值字段 |
| `IS_NULL` / `IS_NOT_NULL` | 字段作为布尔开关 |

完整的属性说明、条件分组与嵌套参数对象见 [注解式查询条件](/core/conditions)。

### 四种构建器能力对比

| 能力 | `QueryWrapper` | `SpecWrapper` | `HqlWrapper` | `SqlWrapper` |
| --- | --- | --- | --- | --- |
| 字段写法 | 实体属性 | 实体属性 / Metamodel | 实体属性路径 | 数据库列名（自动驼峰转下划线） |
| 连表 | 不支持 | `join` / `fetch` | 在语句中书写 | 在 `select` 中书写 |
| 嵌套分组 | 仅 `AND` | `and` / `or` / `anyOf` | `and` / `or` / `anyOf` | `and` / `or` / `anyOf` |
| 注解条件 `apply` | 不支持 | 支持 | 支持 | 支持 |
| 聚合与 union | 不支持 | 需 `raw` | `select` / `groupBy` / `having` | `groupBy` / `having` / `union` |
| 自动逻辑删除过滤 | 不自动追加 | 执行器自动追加 | 不自动追加 | 不自动追加 |
| 典型用途 | 简单动态列表 | 连表、复杂条件分页 | 固定结构 HQL | 方言 SQL、报表、union |

## 排序与分页

### 三种分页方式

| 方式 | 参数 | 是否 `count` | 适用场景 |
| --- | --- | --- | --- |
| Offset 分页 | `PageParams` → `Pageable`（页码从 1 开始） | 是 | 后台列表、需要总页数与随机跳页 |
| 执行器分页 | 直接传 `Pageable`（页码从 0 开始） | `Page` 会统计；`findSlice` 不统计 | 在 Service 内组合查询条件 |
| 游标分页 | `KeysetPageParams` + `KeysetCursor` | 否 | 滚动加载、深翻页、大数据量导出 |

```java
// 后台列表：页码从 1 开始
Pageable pageable = PageParams.builder()
        .page(1)
        .size(20)
        .sort("createTime,desc")
        .entityType(Order.class)
        .build()
        .toPageable();

// 游标分页：第一页不传游标
KeysetPageParams params = KeysetPageParams.builder()
        .size(20)
        .sort(Sort.by("createTime").descending())
        .build();
KeysetPage<Order> page = executor.keyset(spec, params);
if (page.hasNext()) {
    String cursor = page.getNextCursor().encode();
}
```

详见 [安全排序](/core/sorting)、[游标分页](/core/keyset-pagination)。

### 排序规则

- 排序表达式格式：`createTime,desc;id,asc`，字段会按实体校验，也支持别名和白名单。
- 执行器分页时 `Pageable` 携带的排序优先于构造器的 `orderBy`。
- 不要直接把外部传入的字段名交给 `Sort.by(...)`，使用 `Sorts.parse(...)` 或 `PageParams` 校验。

## 场景配方

### 连表过滤 + 去重分页

```java
Specification<Order> spec = SpecWrapper.create(Order.class)
        .join("orderProducts")
        .like("orderProducts.productName", "机械")
        .eq("status", "PAID")
        .toSpecification();

Page<Order> page = executor.findPage(spec, PageRequest.of(0, 10));
```

`join` 后会自动开启 `distinct`，执行器使用 `countDistinct` 统计总数，一对多关联不会放大计数。需要一次带出关联数据时，改用三段式 fetch join 分页：

```java
Page<Order> page = executor.findPage(spec, PageRequest.of(0, 10), List.of("orderProducts"));
```

### 关键字 OR 搜索

```java
Specification<Order> spec = SpecWrapper.create(Order.class)
        .eq("status", "PAID")
        .anyOf(w -> w.like("orderNo", keyword).like("receiverName", keyword))
        .toSpecification();
```

等价于 `status = ? and (order_no like ? or receiver_name like ?)`。也可用 `@QueryCondition(group = "keyword")` 声明同样语义。

### 子查询与存在性判断

```java
HqlWrapper<Order> wrapper = HqlWrapper.create(Order.class)
        .exists("select 1 from OrderItem i where i.order.id = o.id and i.sku = :sku",
                Map.of("sku", "A-1001"));
List<Order> orders = hqlExecutor.queryForList(wrapper);
```

`raw`、`exists`、`notExists`、`having` 只接受开发者编写的静态字符串，查询值通过参数绑定传入。

### 聚合统计

```java
// HQL 聚合：分页时必须显式提供 count 语句
Page<Tuple> page = hqlExecutor.queryForPage(
        "select o.status, count(o) from Order o group by o.status",
        "select count(distinct o.status) from Order o",
        null,
        Tuple.class,
        PageRequest.of(0, 10)
);
```

```java
// 原生 SQL 聚合：getCountSql 会把分组结果包装为子查询统计
SqlWrapper wrapper = SqlWrapper.create("t_order")
        .select("status", "count(*) as total")
        .groupBy("status")
        .having("count(*) > 10");
Page<Object[]> page = sqlExecutor.queryForPage(wrapper, PageRequest.of(0, 10));
```

### 只查询部分字段（DTO 投影）

```java
Page<OrderSummary> page = sqlExecutor.queryForDtoPage(
        "select id, order_no as orderNo, total_amount as totalAmount"
                + " from t_order where status = :status",
        Map.of("status", "PAID"),
        OrderSummary.class,
        PageRequest.of(0, 10)
);
```

HQL 对应的 `queryForDtoList` / `queryForDtoPage` 用法一致，别名匹配忽略大小写与下划线。详见 [DTO 投影](/core/projection)。

### 大数据量导出与批处理

```java
// 事务内流式读取，必须关闭 Stream
try (Stream<Order> stream = executor.stream(spec)) {
    stream.forEach(this::export);
}

// 自动分批 flush / clear，避免持久化上下文膨胀
executor.forEachBatch(spec, 500, batch -> batch.forEach(this::export));
```

`stream` 与 `forEachBatch` 都必须在事务内消费；`forEachBatch` 通过回调抛异常提前终止。

### 批量更新与删除

```java
int updated = hqlExecutor.executeUpdate(
        "update Order o set o.status = :status where o.id in :ids",
        Map.of("status", "CLOSED", "ids", orderIds)
);
```

`executeUpdate` 是事务方法，调用方已有事务时加入当前事务；批量语句绕过持久化上下文，同一事务内已加载的实体需要手动 `clear` / `refresh`。

## 过滤链

使用 `JpaPlusSpecExecutor` 时，以下条件按固定顺序自动以 `AND` 合并：

```text
(逻辑删除条件) AND (租户条件) AND (数据权限条件)
```

- 逻辑删除：`logicDelete(false)` 可关闭，实体没有 `@LogicDelete` 时不会追加。
- 租户：`TenantProvider` 返回 `null` 或空白时不追加。
- 数据权限：`DataPermissionProvider` 未注册或开关关闭时不追加。
- 临时跳过使用 `@IgnoreTenant` / `@IgnoreDataScope`，或 `Tenants.runIgnored(...)` / `DataScopes.runIgnored(...)`。
- **HQL、原生 SQL 与 `QueryWrapper` 不会自动追加逻辑删除、租户与数据权限条件**，需要自行在语句中处理。

详见 [常见问题](/faq)、[过滤跳过](/core/filter-ignore)、[多租户](/core/tenant)、[行级数据权限](/core/data-permission)。

## 常见坑

| 现象 | 原因与处理 |
| --- | --- |
| 分组查询分页总数不对 | 自动派生 count 不适用于 `group by`、`select distinct`、多根实体，需显式传入 count 语句 |
| 构造器的排序没生效 | 分页查询中 `Pageable` 的排序优先于构造器排序 |
| 页码差一 | `PageParams` 页码从 1 开始，`PageRequest` / 执行器页码从 0 开始 |
| 模糊查询匹配到了 `%` / `_` | `like` 不转义通配符，用户输入需自行转义 |
| 字段名写错直到运行才报错 | 字符串字段路径不做元模型校验，建议用 Metamodel 或常量集中管理 |
| 循环里拼接了用户输入 | `raw` / `exists` / `having` 只能传静态字符串，值一律走参数绑定 |
| 查询结果包含已删除数据 | 只有 Criteria 查询（执行器 / SpecWrapper）会自动追加逻辑删除过滤 |
| 线程间共享异常或状态错乱 | 构建器是可变对象，不是线程安全对象，不要跨请求共享 |

## 与其他查询页面的关系

- [动态条件查询](/core/query-wrapper)：`QueryWrapper` 与 `JpaPlusDao`
- [Specification 构建器](/core/specification)：条件、连表、fetch join、嵌套分组
- [Specification 执行器](/core/executor)：分页、切片、流式、fetch join 分页
- [注解式查询条件](/core/conditions)：参数对象与 `@QueryCondition`
- [安全排序](/core/sorting) / [游标分页](/core/keyset-pagination)：排序与分页
- [HQL 查询](/query/hql) / [原生 SQL 查询](/query/sql)：语句构建、聚合、union、批量更新
- [DTO 投影](/core/projection)：列到 DTO 的映射

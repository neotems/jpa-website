# 逻辑删除

逻辑删除通过实体字段注解实现：标注字段为 `false` 表示未删除，查询侧统一追加过滤，写侧提供标记方法。

## 使用场景

- 业务数据删除后需要保留记录以便恢复或审计，不希望真正物理删除。
- 查询时自动过滤已删除数据，避免每个查询都手写 `deleted = false`。
- 删除父记录时需要级联标记子记录，或需要恢复已删除记录。

## 快速上手

1. 在实体删除标记字段上标注 `@LogicDelete`（`Boolean` 字段默认 `false` 表示未删除）。
2. 使用 `LogicDeletes.deleteById` / `delete` 执行删除，用 `LogicDeletes.restoreById` 恢复。
3. 使用 `JpaPlusSpecExecutor` 查询时自动追加过滤；使用 `SpecWrapper` 时调用 `.filterDeleted()`。
4. 全局开关为 `neopen.jpa.logic-delete.enabled`，需要读取已删除数据时可临时关闭或使用作用域。

## 声明

```java
@Entity
public class Order {

    @LogicDelete
    private Boolean deleted = Boolean.FALSE;
}
```

| 约束 | 说明 |
| --- | --- |
| 字段类型 | `Boolean` 或 `boolean` |
| 未删除值 | `false` |
| 已删除值 | `true` |
| 继承 | 注解可从父类继承，元数据按实体类型缓存 |

## 查询过滤

```java
Specification<Order> spec = SpecWrapper.create(Order.class)
        .filterDeleted()
        .like("orderNo", "DS")
        .toSpecification();

// 或与已有 Specification 组合
Specification<Order> filtered = LogicDeletes.filter(Order.class, spec);
```

`JpaPlusSpecExecutor` 默认自动追加逻辑删除过滤，可通过 `logicDelete(false)` 关闭。

## 写侧删除

```java
int affected = LogicDeletes.deleteById(entityManager, Order.class, 1L);
int batch = LogicDeletes.deleteAllById(entityManager, Order.class, ids);
int marked = LogicDeletes.deleteAll(entityManager, Order.class, orders);
```

| 方法 | 行为 |
| --- | --- |
| `deleteById(EntityManager, Class<T>, Object id)` | 执行 JPQL 更新，把逻辑删除字段置为 `true` |
| `deleteAllById(EntityManager, Class<T>, Collection<?> ids)` | 同上，批量主键 |
| `deleteAll(EntityManager, Class<T>, Collection<T> entities)` | 直接修改受管实体字段，由持久化上下文在提交时同步 |

差异：

- `deleteById` / `deleteAllById` 走批量更新语句，**不会触发实体生命周期回调**，也不刷新已加载的实体状态。
- `deleteAll` 要求实体处于托管状态，改的是内存中的字段值。
- 实体未标注 `@LogicDelete` 时，三个方法都抛 `IllegalArgumentException`。

## 级联逻辑删除

父实体逻辑删除时，如果希望关联的子记录一并标记删除，在父实体的关联字段上标注 `@LogicDeleteCascade`：

```java
@Entity
public class Order {

    @Id
    private Long id;

    @LogicDelete
    private Boolean deleted = Boolean.FALSE;

    @OneToMany(mappedBy = "order")
    @LogicDeleteCascade
    private List<OrderItem> items;
}

@Entity
public class OrderItem {

    @Id
    private Long id;

    @ManyToOne
    private Order order;

    @LogicDelete
    private Boolean deleted = Boolean.FALSE;
}
```

删除父实体时，所有指向该父实体的子记录会同步标记为已删除：

```java
// 标记订单已删除，并级联标记未删除的订单明细
int affected = LogicDeletes.deleteById(entityManager, Order.class, 1L);
```

| 约束 | 说明 |
| --- | --- |
| 关联注解 | 级联字段必须同时标注 `@OneToMany(mappedBy = ...)` 或 `@OneToOne(mappedBy = ...)`，子实体持有指向父实体的外键 |
| 子实体要求 | 子实体必须标注 `@LogicDelete` |
| 子实体类型 | 优先取关联注解的 `targetEntity`，未声明时按字段类型或集合泛型解析；集合字段需要声明具体泛型参数 |
| 关联字段 | `mappedBy` 必填，且子实体上必须存在同名字段 |
| 校验时机 | 首次对实体执行级联删除时扫描并缓存元数据；声明不合法会抛出 `IllegalArgumentException` |
| 继承 | 级联字段会沿实体父类查找 |

行为说明：

- **触发入口**：`LogicDeletes#deleteById`、`deleteAllById`、`deleteAll`，以及委托这些方法的 `JpaPlusSpecExecutor` 删除方法；恢复方法不触发级联。
- **多层递归**：子实体同样声明 `@LogicDeleteCascade` 时继续向下传播；按已访问的主键去重，循环引用不会重复处理。
- **跳过已删除记录**：级联只匹配 `deleted = false` 的子记录，不会重复更新，也不会由已删除的子记录继续触发下一层。
- **返回值**：只统计当前实体受影响的行数，不包含级联更新的子实体。
- **执行方式**：通过 `EntityManager` 直接执行 JPQL 更新，不触发实体生命周期回调，不追加租户与数据权限条件，需要调用方处于事务内。
- **恢复不级联**：`restoreById` 等恢复方法只恢复当前实体，不会自动恢复被级联删除的子记录，需要时对子实体单独恢复。
- **物理删除不受影响**：`AbstractJpaPlusDao`、`JpaRepository#deleteById` 等物理删除不会触发级联。

示例工程中的归档目录与文件演示了上述行为，见[示例项目](/examples)。

## 恢复

```java
int restored = LogicDeletes.restoreById(entityManager, Order.class, 1L);
int batch = LogicDeletes.restoreAllById(entityManager, Order.class, ids);
int cleared = LogicDeletes.restoreAll(entityManager, Order.class, orders);
```

| 方法 | 行为 |
| --- | --- |
| `restoreById(EntityManager, Class<T>, Object id)` | 执行 JPQL 更新，把逻辑删除字段置为 `false` |
| `restoreAllById(EntityManager, Class<T>, Collection<?> ids)` | 同上，批量主键；空集合直接返回 0 |
| `restoreAll(EntityManager, Class<T>, Collection<T> entities)` | 直接修改托管实体的字段，提交时由脏检查同步 |

与删除方法一致：批量更新不触发生命周期回调；`restoreAll` 要求实体处于托管状态。恢复同样不校验数据是否真的处于删除状态，重复调用返回受影响行数。

## 全局开关

```java
LogicDeletes.setEnabled(false);   // 维护任务需要读取已删除数据时
```

```yaml
neopen:
  jpa:
    logic-delete:
      enabled: false
```

- 开关只影响**查询过滤**，写侧方法不受影响。
- 也可以通过 `LogicDeletes.isEnabled()` 读取当前状态。
- 可用 `LogicDeletes.isLogicDeleted(Order.class)` 判断实体是否声明了逻辑删除字段。

多数据源场景可以按作用域单独关闭过滤，不影响主库：

```java
LogicDeletes.setEnabled("secondary", false);

JpaPlusScope.run("secondary", () -> {
    // 这里查询不过滤已删除数据
    secondaryRepository.findAll(spec);
});
```

对应的配置项为 `neopen.jpa.scopes.<name>.logic-delete-enabled`，详见[配置项](/reference/configuration)。

## 适用边界

- 过滤只对 JPA Criteria 查询生效，包括 `SpecWrapper`、`JpaPlusSpecExecutor`。
- 原生 SQL 不会自动追加条件，需要在语句中自行处理。
- HQL 构建器同样不会自动拼接删除条件，需要显式写 `eq("deleted", false)`。
- `AbstractJpaPlusDao` 的删除方法执行物理删除，与逻辑删除无关，也不会触发 `@LogicDeleteCascade`。
- 级联逻辑删除仅支持 `@OneToMany` / `@OneToOne` 反向关联（子表持有外键），不支持 `@ManyToMany` 与 `@ManyToOne` 方向的级联。

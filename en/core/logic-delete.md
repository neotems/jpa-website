# Logical Deletion

Logical deletion is implemented through an entity field annotation: the annotated field being `false` means not deleted, the query side appends the filter uniformly, and the write side provides marking methods.

## When to use

- Deleted business data should be kept for recovery or auditing rather than physically removed.
- Queries should filter deleted rows automatically instead of hand-writing `deleted = false`.
- Deleting a parent record should cascade the mark to children, or deleted records need restoring.

## Quick start

1. Annotate the delete flag field with `@LogicDelete` (`Boolean` defaulting to `false` means not deleted).
2. Delete with `LogicDeletes.deleteById` / `delete`, restore with `LogicDeletes.restoreById`.
3. `JpaPlusSpecExecutor` queries append the filter automatically; with `SpecWrapper` call `.filterDeleted()`.
4. The global switch is `neopen.jpa.logic-delete.enabled`; disable it temporarily or via a scope when deleted data must be read.

## Declaration

```java
@Entity
public class Order {

    @LogicDelete
    private Boolean deleted = Boolean.FALSE;
}
```

| Constraint | Description |
| --- | --- |
| Field type | `Boolean` or `boolean` |
| Not deleted value | `false` |
| Deleted value | `true` |
| Inheritance | The annotation can be inherited from a parent class; metadata is cached by entity type |

## Query Filtering

```java
Specification<Order> spec = SpecWrapper.create(Order.class)
        .filterDeleted()
        .like("orderNo", "DS")
        .toSpecification();

// 或与已有 Specification 组合
Specification<Order> filtered = LogicDeletes.filter(Order.class, spec);
```

`JpaPlusSpecExecutor` appends the logical deletion filter automatically by default, which can be turned off with `logicDelete(false)`.

## Write-Side Deletion

```java
int affected = LogicDeletes.deleteById(entityManager, Order.class, 1L);
int batch = LogicDeletes.deleteAllById(entityManager, Order.class, ids);
int marked = LogicDeletes.deleteAll(entityManager, Order.class, orders);
```

| Method | Behavior |
| --- | --- |
| `deleteById(EntityManager, Class<T>, Object id)` | Executes a JPQL update setting the logical deletion field to `true` |
| `deleteAllById(EntityManager, Class<T>, Collection<?> ids)` | Same as above, with batch primary keys |
| `deleteAll(EntityManager, Class<T>, Collection<T> entities)` | Modifies the managed entity fields directly; the persistence context synchronizes them on commit |

Differences:

- `deleteById` / `deleteAllById` use bulk update statements, **do not trigger entity lifecycle callbacks**, and do not refresh the state of already loaded entities.
- `deleteAll` requires the entities to be in a managed state and changes the field values in memory.
- When the entity is not annotated with `@LogicDelete`, all three methods throw `IllegalArgumentException`.

## Cascade Logical Deletion

When deleting a parent entity should also mark its related child rows as deleted, annotate the parent association field with `@LogicDeleteCascade`:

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

Deleting the parent entity marks all child rows pointing to it as deleted at the same time:

```java
// Marks the order as deleted and cascades to non-deleted order items
int affected = LogicDeletes.deleteById(entityManager, Order.class, 1L);
```

| Constraint | Description |
| --- | --- |
| Association annotation | The cascade field must also be annotated with `@OneToMany(mappedBy = ...)` or `@OneToOne(mappedBy = ...)`; the child entity holds the foreign key to the parent |
| Child entity | The child entity must be annotated with `@LogicDelete` |
| Child type | Resolved from the association's `targetEntity` first, otherwise from the field type or the collection generic type; collection fields must declare a concrete generic argument |
| Association field | `mappedBy` is required and the child entity must have a field with that name |
| Validation timing | Metadata is scanned and cached the first time cascade deletion runs for the entity; an invalid declaration throws `IllegalArgumentException` |
| Inheritance | Cascade fields are looked up along the entity superclass chain |

Behavior:

- **Entry points**: `LogicDeletes#deleteById`, `deleteAllById` and `deleteAll`, plus the `JpaPlusSpecExecutor` delete methods delegating to them. Restore methods do not cascade.
- **Multi-level recursion**: When a child entity also declares `@LogicDeleteCascade`, the cascade continues downward; visited primary keys are deduplicated so cyclic references are handled safely.
- **Skipping deleted rows**: The cascade only matches child rows with `deleted = false`, so they are not updated twice and already-deleted rows do not trigger the next level.
- **Return value**: Counts only rows affected in the current entity, excluding cascaded child entities.
- **Execution**: Runs JPQL updates directly through the `EntityManager`; it does not trigger entity lifecycle callbacks and does not append tenant or data-permission conditions. The caller must run inside a transaction.
- **Restore does not cascade**: Restore methods such as `restoreById` only restore the current entity and never restore cascaded children automatically; restore the child entities separately when needed.
- **Physical deletion is unaffected**: Physical deletion through `AbstractJpaPlusDao` or `JpaRepository#deleteById` does not trigger the cascade.

The archive folders and files in the example project demonstrate this behavior; see the [Example Project](/en/examples).

## Restoring

```java
int restored = LogicDeletes.restoreById(entityManager, Order.class, 1L);
int batch = LogicDeletes.restoreAllById(entityManager, Order.class, ids);
int cleared = LogicDeletes.restoreAll(entityManager, Order.class, orders);
```

| Method | Behavior |
| --- | --- |
| `restoreById(EntityManager, Class<T>, Object id)` | Executes a JPQL update setting the logical deletion field to `false` |
| `restoreAllById(EntityManager, Class<T>, Collection<?> ids)` | Same as above, with batch primary keys; an empty collection returns 0 |
| `restoreAll(EntityManager, Class<T>, Collection<T> entities)` | Modifies managed entity fields directly; dirty checking synchronizes them on commit |

As with deletion: bulk updates do not trigger lifecycle callbacks, and `restoreAll` requires managed entities. Restoration does not check whether a row is actually deleted; repeated calls return the affected row count.

## Global Switch

```java
LogicDeletes.setEnabled(false);   // 维护任务需要读取已删除数据时
```

```yaml
neopen:
  jpa:
    logic-delete:
      enabled: false
```

- The switch only affects **query filtering**; write-side methods are unaffected.
- The current state can also be read with `LogicDeletes.isEnabled()`.
- `LogicDeletes.isLogicDeleted(Order.class)` can be used to check whether an entity declares a logical deletion field.

In a multi-datasource setup, filtering can be disabled per scope without affecting the primary database:

```java
LogicDeletes.setEnabled("secondary", false);

JpaPlusScope.run("secondary", () -> {
    // Queries here do not filter logically deleted rows
    secondaryRepository.findAll(spec);
});
```

The matching property is `neopen.jpa.scopes.<name>.logic-delete-enabled`, see [Configuration](/en/reference/configuration).

## Applicable Boundaries

- Filtering only takes effect for JPA Criteria queries, including `SpecWrapper` and `JpaPlusSpecExecutor`.
- Native SQL does not append conditions automatically; handle it in the statements yourself.
- The HQL builder likewise does not append deletion conditions automatically; write `eq("deleted", false)` explicitly.
- The delete methods of `AbstractJpaPlusDao` perform physical deletion and are unrelated to logical deletion; they do not trigger `@LogicDeleteCascade` either.
- Cascade logical deletion only supports `@OneToMany` / `@OneToOne` inverse associations (the child table holds the foreign key); `@ManyToMany` and `@ManyToOne` cascade are not supported.

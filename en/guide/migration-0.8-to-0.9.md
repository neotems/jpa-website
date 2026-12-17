# Migrating 0.8 → 0.9

0.9.0 is the last feature and quality release before 1.0: it completes 3 API naming clean-ups, adds cascade logical deletion, and provides the migration notes, deprecation policy and release quality gates. This page covers upgrade steps, code replacements, how to enable new features, behavior changes and rollback.

## Prerequisites

| Item | Requirement |
| --- | --- |
| JDK | 17 or later |
| Spring Boot | 3.x (verified on 3.2–3.5) |
| JPA implementation | Hibernate 6.x |
| Namespace | `jakarta.persistence.*` (do not mix with `javax.persistence.*`) |
| Maven | 3.x |

Upgrading from 0.8.x (including 0.8.1) does not require changing the framework or JDK version.

## Upgrade steps

### 1. Upgrade the dependencies

```xml
<dependency>
    <groupId>io.github.neopen</groupId>
    <artifactId>spring-boot-jpa-plus-starter</artifactId>
    <version>0.9.0</version>
</dependency>
```

Upgrade the extension module together when it is used:

```xml
<dependency>
    <groupId>io.github.neopen</groupId>
    <artifactId>spring-boot-jpa-plus-extension</artifactId>
    <version>0.9.0</version>
</dependency>
```

- Remove version pins for 0.8.x (`dependencyManagement` or fixed versions in the parent POM).
- If you reference `-core`, `-autoconfigure` or `-convert` directly, keep them on the same version as the starter.

### 2. Replace the 3 changed types

0.9.0 has only 3 breaking changes, all of them renames or removals:

| Item | 0.8.x | 0.9.0 | Action |
| --- | --- | --- | --- |
| Conversion interface | `BaseVoCommom<T, V>` | `VoConverter<T, V>` | Replace the type name; package stays the same |
| Conversion method | `setCommonVo(T entity)` | `convert(T entity)` | Update the return type in overridden `baseVo`; rename direct calls as well |
| Query condition value type | `query.QueryCondition` | `query.QueryCriterion` | Replace the `import` and variable / parameter types |
| Cache class | `extension.cache.MyLruCache` | Removed | Replace with `LRUCache` in the same package |

Conversion service example:

```java
// 0.8.x
public class OrderVoService implements BaseVoService<Order, OrderVo> {

    @Override
    public <S extends OrderVo> BaseVoCommom<Order, S> baseVo(Order entity) {
        return t -> toVo(t);
    }
}

// 0.9.0
public class OrderVoService implements BaseVoService<Order, OrderVo> {

    @Override
    public <S extends OrderVo> VoConverter<Order, S> baseVo(Order entity) {
        return t -> toVo(t);
    }
}
```

Notes:

- The `@QueryCondition` annotation name and package (`io.github.neopen.core.persistence.condition`) are unchanged; only the value class with the same simple name in the `query` package was renamed. Wildcard imports of `io.github.neopen.core.persistence.query.*` no longer conflict with the annotation name.
- Code that only calls `BaseVoService#parseVo(...)`, chains `QueryWrapper` methods, or uses the `@QueryCondition` annotation needs no changes.
- `MyLruCache` was already marked as an internal implementation in 0.8.x; replace it with `LRUCache` directly.
- Other public APIs, SQL behavior and defaults are unchanged apart from these 3 items.

### 3. Check configuration keys

0.9.0 adds, removes and renames no configuration keys; `neopen.jpa.*`, `neopen.extension.*` and datasource scope properties from 0.8.x keep working, so usually nothing needs to change. After upgrading, verify:

- Logical deletion switch: `neopen.jpa.logic-delete.enabled`
- Datasource scopes: `neopen.jpa.scopes.<name>.logic-delete-enabled`
- Batch, audit, encryption, tenant, data-permission and context-propagation settings are unchanged

See [Configuration](/en/reference/configuration) for the full list.

### 4. Start and regress

1. Start the application and confirm there is no `ClassNotFoundException` / `NoSuchMethodError`; check in particular for leftover `BaseVoCommom`, `query.QueryCondition` and `MyLruCache` references.
2. Enable SQL logging and compare queries before and after the upgrade: logical deletion, condition groups, `Specification`, `HqlWrapper` and `SqlWrapper` behavior stays the same.
3. Run conversion-related unit tests and core business flows to confirm results are unchanged.

### 5. Enable new features when needed

New features are off by default; behavior stays the same as 0.8.x unless you add the annotation:

| Feature | How to enable | Documentation |
| --- | --- | --- |
| Cascade logical deletion | Annotate a parent `@OneToMany(mappedBy = ...)` or `@OneToOne(mappedBy = ...)` field with `@LogicDeleteCascade` | [Logical Deletion](/en/core/logic-delete) |

The example project adds a `/feature/cascade` endpoint demonstrating this; see the [Example Project](/en/examples).

## Behavior and notes

### Cascade logical deletion

- Only supports `@OneToMany(mappedBy = ...)` / `@OneToOne(mappedBy = ...)` inverse associations (the child table holds the foreign key), and the child entity must be annotated with `@LogicDelete`. `@ManyToMany` and `@ManyToOne` cascade are not supported.
- Triggered by `LogicDeletes#deleteById`, `deleteAllById` and `deleteAll`, plus the `JpaPlusSpecExecutor` delete methods delegating to them. Restore methods and physical deletion do not cascade.
- The cascade runs JPQL bulk updates: it does not trigger entity lifecycle callbacks and does not append tenant or data-permission conditions; the caller must run inside a transaction.
- The return value counts only rows affected in the current entity. Already-deleted child rows are skipped, and multi-level recursion deduplicates primary keys so cyclic references are handled safely.
- Restoring the parent never restores cascaded children automatically; restore the child entities separately when needed.
- An invalid declaration (missing association annotation, `mappedBy`, unresolvable child type, or a child entity without `@LogicDelete`) throws `IllegalArgumentException` the first time the cascade is triggered.

See [Logical Deletion](/en/core/logic-delete) for the full description.

## Verification checklist

- [ ] Only 0.9.0 appears in the dependency tree (`mvn dependency:tree | findstr jpa-plus`)
- [ ] No leftover `BaseVoCommom`, `query.QueryCondition` or `MyLruCache` references in the codebase
- [ ] Application starts without auto-configuration errors
- [ ] Core query SQL matches the pre-upgrade output
- [ ] Entities using cascade logical deletion mark both parent and child rows deleted, and restoring the parent leaves children deleted
- [ ] Each enabled new feature is smoke-tested against the documentation

## Rollback

- Downgrade starter / extension to 0.8.x (0.8.1 or 0.8.0) to restore the previous behavior.
- If the code now uses `VoConverter`, `QueryCriterion` or `@LogicDeleteCascade`, revert those changes before rolling back, otherwise the application fails to start because the classes or annotations do not exist.
- 0.9.0 changes no table structure. After using cascade logical deletion and rolling back, the cascade simply stops working; rows already marked deleted stay as they are, and you can restore children manually when needed.

## FAQ

**Compilation fails to find `BaseVoCommom`?**

It was renamed to `VoConverter` in the same package, and `setCommonVo` was renamed to `convert`; see the replacement table above.

**Query results got smaller after upgrading?**

0.9.0 does not change query filtering or data-permission semantics. Check whether `@LogicDeleteCascade` was added by mistake (the annotation only affects write-side deletion, not queries), or whether a missed import during the rename changed a condition branch.

**Cascade deletion is not taking effect?**

Check in order: the parent field declares both the association annotation and `mappedBy`; the `mappedBy` field exists on the child entity; the child entity is annotated with `@LogicDelete`. Also note that physical deletion through `JpaRepository#deleteById` or `AbstractJpaPlusDao` does not trigger the cascade.

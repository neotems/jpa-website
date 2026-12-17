# 慢方法日志

`@SlowLog` 在方法耗时达到阈值时输出 WARN 日志，用于快速定位接口或批处理的性能问题。

## 使用场景

- 排查偶发慢接口，希望超过阈值时自动在日志中给出类名、方法名与耗时。
- 批处理、导出等长耗时方法需要单独设置告警阈值。
- 需要定位到具体 SQL 时，配合本页下方的慢 SQL 日志一起使用。

## 前置条件

需要引入扩展模块：

```xml
<dependency>
    <groupId>io.github.neopen</groupId>
    <artifactId>spring-boot-jpa-plus-extension</artifactId>
    <version>${version}</version>
</dependency>
```

切面默认启用，可通过 `neopen.extension.slow-log.enabled=false` 关闭。

## 用法

```java
@SlowLog(threshold = 200)
public List<Order> loadOrders(Long userId) {
    // ...
}
```

| 属性 | 默认值 | 说明 |
| --- | --- | --- |
| `threshold` | 500 | 触发日志的耗时阈值，单位毫秒 |

## 日志格式

```text
Slow method OrderService.loadOrders(..) took 812 ms (threshold 200 ms)
```

使用 `SlowLogAspect` 作为日志名，方便单独配置级别或接入告警。

## 行为说明

- 方法正常返回和抛出异常都会记录耗时，异常仍按原样向外传播。
- 耗时按毫秒向下取整，达到阈值即记录。
- 不修改返回值，也不改变异常类型。

## 配置开关

```yaml
neopen:
  extension:
    slow-log:
      enabled: true
```

默认启用。关闭后切面不再注册。

## 数据库慢 SQL

慢方法日志只能定位到方法，无法指出具体语句。开启内置的慢 SQL 日志后，Hibernate 会把执行时间超过阈值的 SQL 输出到 `org.hibernate.SQL_SLOW` 日志器：

```yaml
neopen:
  jpa:
    slow-sql:
      enabled: true
      threshold-ms: 1000
```

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `neopen.jpa.slow-sql.enabled` | `false` | 是否开启慢 SQL 日志 |
| `neopen.jpa.slow-sql.threshold-ms` | `1000` | 触发阈值，单位毫秒，必须大于 0 |

日志级别设为 `WARN` 即可看到慢查询；需要同时输出绑定参数时，配合 `hibernate.show_sql` 或 SQL 日志器使用。

```yaml
logging:
  level:
    org.hibernate.SQL_SLOW: warn
```

## 注意事项

- 阈值按方法单独配置，建议区分查询、写入与批处理设置不同阈值。
- 日志只反映单次调用耗时，定位性能问题时应结合调用链与数据库慢查询日志。

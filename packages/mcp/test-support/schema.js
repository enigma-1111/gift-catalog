export function validateAgainstSchema(instance, schema, root = schema) {
  const errors = [];
  visit(instance, schema, root, "$", errors);
  return errors;
}

function visit(instance, schema, root, path, errors) {
  if (schema == null || schema === true) return;
  if (schema === false) {
    errors.push(`${path}: schema rejected value`);
    return;
  }

  if (schema.$ref) {
    visit(instance, resolveRef(schema.$ref, root), root, path, errors);
    return;
  }

  if (schema.anyOf) {
    const ok = schema.anyOf.some((option) => {
      const nested = [];
      visit(instance, option, root, path, nested);
      return nested.length === 0;
    });
    if (!ok) errors.push(`${path}: did not match anyOf`);
  }

  if (schema.allOf) {
    for (const option of schema.allOf) {
      visit(instance, option, root, path, errors);
    }
  }

  if (schema.not) {
    const nested = [];
    visit(instance, schema.not, root, path, nested);
    if (nested.length === 0) errors.push(`${path}: matched forbidden schema`);
  }

  if (Object.prototype.hasOwnProperty.call(schema, "const") && instance !== schema.const) {
    errors.push(`${path}: expected const ${JSON.stringify(schema.const)}`);
  }

  if (schema.enum && !schema.enum.includes(instance)) {
    errors.push(`${path}: expected one of ${schema.enum.join(", ")}`);
  }

  if (schema.type && !matchesType(instance, schema.type)) {
    errors.push(`${path}: expected type ${schema.type}`);
    return;
  }

  if (typeof instance === "string") {
    if (schema.minLength != null && instance.length < schema.minLength) {
      errors.push(`${path}: shorter than minLength ${schema.minLength}`);
    }
    if (schema.maxLength != null && instance.length > schema.maxLength) {
      errors.push(`${path}: longer than maxLength ${schema.maxLength}`);
    }
    if (schema.pattern && !new RegExp(schema.pattern).test(instance)) {
      errors.push(`${path}: does not match pattern ${schema.pattern}`);
    }
    if (schema.format === "uri") {
      try {
        new URL(instance);
      } catch {
        errors.push(`${path}: invalid uri`);
      }
    }
  }

  if (Array.isArray(instance) && schema.items) {
    instance.forEach((item, index) => {
      visit(item, schema.items, root, `${path}[${index}]`, errors);
    });
  }

  if (isObject(instance)) {
    for (const key of schema.required ?? []) {
      if (!Object.prototype.hasOwnProperty.call(instance, key)) {
        errors.push(`${path}: missing required property ${key}`);
      }
    }
    const properties = schema.properties ?? {};
    for (const [key, value] of Object.entries(instance)) {
      if (properties[key]) {
        visit(value, properties[key], root, `${path}.${key}`, errors);
      } else if (schema.additionalProperties === false) {
        errors.push(`${path}: unexpected property ${key}`);
      } else if (isObject(schema.additionalProperties)) {
        visit(value, schema.additionalProperties, root, `${path}.${key}`, errors);
      }
    }
  }
}

function resolveRef(ref, root) {
  if (!ref.startsWith("#/")) {
    throw new Error(`Unsupported $ref ${ref}`);
  }
  return ref
    .slice(2)
    .split("/")
    .reduce((node, part) => node[part], root);
}

function matchesType(value, type) {
  const types = Array.isArray(type) ? type : [type];
  return types.some((entry) => {
    switch (entry) {
      case "object":
        return isObject(value);
      case "array":
        return Array.isArray(value);
      case "string":
        return typeof value === "string";
      case "number":
        return typeof value === "number";
      case "integer":
        return Number.isInteger(value);
      case "boolean":
        return typeof value === "boolean";
      case "null":
        return value === null;
      default:
        return false;
    }
  });
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

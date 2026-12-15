from irrigation_ml import train_and_save_model


if __name__ == "__main__":
    bundle = train_and_save_model()
    print(f"Trained {bundle['model_name']} on {bundle['dataset_rows']} rows.")
    for name, metrics in bundle["evaluations"].items():
        print(
            f"{name}: accuracy={metrics['accuracy_percent']}%, "
            f"macro-F1={metrics['macro_f1_percent']}%"
        )
